// Dunia bersama di server: pemain, simulasi gerak, chat, dan moderasi. Tidak tahu soal WebSocket.
import { boostFor, effectiveMode, isSecretItem, nearestRelic } from '../../client/src/world/secret.ts';
import type { Customization } from '../../client/src/character/catalog.ts';
import { censor, cleanText } from '../../client/src/net/chatFilter.ts';
import { CHAT_MAX, type AdminAction, type PublicPlayer, type RemoteState, type ServerMessage } from '../../client/src/net/protocol.ts';
import { isCheating, isAdminRole, NO_ADMIN, type AdminMode } from '../../client/src/world/adminMode.ts';
import { BOUNDS } from '../../client/src/world/map.ts';
import { applyCommand, leaveArenaSeat, MAX_COMMAND_DT, sitAtArena, spawnSim, type Command, type Sim } from '../../client/src/world/actions.ts';
import { animationOf } from '../../client/src/world/animation.ts';
import { advance, newRun, type Run } from '../../client/src/world/parkour.ts';

/** Cadangan waktu maksimal untuk menyerap jeda jaringan. Ini batas anti speed-hack. */
const MAX_BUDGET = 1;
const START_BUDGET = 0.5;
const IDLE_AFTER_MS = 600;
const RESUME_MS = 60_000;
const CHAT_WINDOW_MS = 10_000;
const CHAT_PER_WINDOW = 5;
const CHAT_GAP_MS = 600;

export interface Account { /** Role dari database. Hanya admin/super_admin yang boleh memakai mode admin. */ role: 'player' | 'admin' | 'super_admin'; userId: string; username: string | null; look: Customization; blocked: string[]; muted: boolean; /** Pet aktif dari database (hanya pet yang dimiliki, dicek database). */ pet?: string | null; /** Relik ruang rahasia yang sudah diklaim (database). */ secretItems?: string[]; }

interface Member {
  /** ID sementara yang dilihat pemain lain. ID akun tidak pernah dikirim ke pemain lain. */
  id: string;
  account: Account;
  name: string;
  blocked: Set<string>;
  sim: Sim;
  /** Kemajuan parkour menurut server. */
  run: Run;
  ack: number;
  budget: number;
  budgetAt: number;
  lastCommandAt: number;
  chatTimes: number[];
  lastChat: string;
  /** Mode admin yang berlaku (selalu NO_ADMIN untuk pemain biasa). */
  mode: AdminMode;
  /** Relik ruang rahasia yang dimiliki (dari database). */
  items: Set<string>;
  send(message: ServerMessage): void;
}

export function createWorld(options: { now?: () => number; newId: () => string; onFinish?: (userId: string, memberId: string, run: Run) => void; onCheckpoint?: (userId: string) => void }) {
  const now = options.now ?? Date.now;
  const members = new Map<string, Member>();
  const resting = new Map<string, { sim: Sim; at: number }>();
  let joined = 0;

  /** Blokir berlaku dua arah. */
  const separated = (a: Member, b: Member) => a.blocked.has(b.account.userId) || b.blocked.has(a.account.userId);
  const publicFor = (viewer: Member, m: Member): PublicPlayer =>
    ({ id: m.id, name: m.name, look: m.account.look, blocked: viewer.blocked.has(m.account.userId), pet: m.account.pet ?? null });
  const visible = (m: Member) => !m.mode.hidden;
  const takenSeats = (except: Member) => new Set([...members.values()].flatMap((m) =>
    m !== except && m.sim.activity?.kind === 'sit' && m.sim.activity.seat !== null ? [m.sim.activity.seat] : []));

  function leave(id: string) {
    const member = members.get(id);
    if (!member) return;
    members.delete(id);
    resting.set(member.account.userId, { sim: member.sim, at: now() });
    for (const other of members.values()) other.send({ type: 'leave', id });
  }

  return {
    size: () => members.size,
    memberIdFor: (userId: string) => [...members.values()].find((m) => m.account.userId === userId)?.id ?? null,
    userIdOf: (id: string) => members.get(id)?.account.userId ?? null,
    simOf: (id: string) => members.get(id)?.sim ?? null,
    leave,

    join(account: Account, send: Member['send']): string {
      const t = now();
      for (const [userId, r] of resting) if (t - r.at > RESUME_MS) resting.delete(userId);
      const id = options.newId();
      // Sambung ulang dalam satu menit: lanjut dari posisi terakhir. Selain itu, sebar sedikit di titik muncul.
      const previous = resting.get(account.userId);
      resting.delete(account.userId);
      const sim = previous ? previous.sim : spawnSim();
      if (!previous) sim.x += ((joined % 5) - 2) * 0.9;
      if (sim.activity?.kind === 'sit') sim.activity = null, sim.y = 0;
      if (sim.activity?.kind === 'slide') sim.activity = null, sim.y = 0, sim.x = -40, sim.z = 52;
      // Kursi arena hanya diberikan lagi oleh pengelola arena.
      if (sim.activity?.kind === 'arena') Object.assign(sim, leaveArenaSeat(sim));
      joined++;
      const member: Member = {
        id, account, send, sim, run: newRun(), name: account.username ?? `Santri-${id.slice(0, 4)}`,
        blocked: new Set(account.blocked), mode: NO_ADMIN, items: new Set((account.secretItems ?? []).filter(isSecretItem)), ack: 0, budget: START_BUDGET, budgetAt: t, lastCommandAt: t, chatTimes: [], lastChat: '',
      };
      const others = [...members.values()];
      members.set(id, member);
      send({ type: 'welcome', you: id, name: member.name, sim, muted: account.muted, admin: isAdminRole(account.role), secret: [...member.items], players: others.filter(visible).map((o) => publicFor(member, o)) });
      for (const other of others) other.send({ type: 'join', player: publicFor(other, member) });
      return id;
    },

    send(id: string, message: ServerMessage) { members.get(id)?.send(message); },
    sendAll(message: ServerMessage) { for (const m of members.values()) m.send(message); },
    /** Untuk arena: posisi resmi menurut server. */
    playerOf(id: string) {
      const m = members.get(id);
      return m ? { userId: m.account.userId, name: m.name, x: m.sim.x, z: m.sim.z } : null;
    },
    seatAt(id: string, arena: number, seat: number) {
      const m = members.get(id);
      if (m) m.sim = sitAtArena(m.sim, arena, seat);
    },
    release(id: string) {
      const m = members.get(id);
      if (m) m.sim = leaveArenaSeat(m.sim);
    },

    input(id: string, commands: Command[]) {
      const m = members.get(id);
      if (!m) return;
      const t = now();
      m.budget = Math.min(MAX_BUDGET, m.budget + (t - m.budgetAt) / 1000);
      m.budgetAt = t;
      for (const command of commands) {
        if (command.seq <= m.ack) continue; // ulangan atau urutan mundur
        const dt = Math.max(0, Math.min(command.dt, MAX_COMMAND_DT, m.budget));
        m.budget -= dt;
        m.sim = applyCommand(m.sim, { ...command, dt, course: m.run.course }, takenSeats(m), m.run.cp, effectiveMode(m.mode, boostFor(m.items.size), m.run.status === 'running'));
        const before = m.run;
        // Mode admin aktif = tidak ada catatan parkour.
        m.run = isCheating(m.mode) ? newRun() : advance(m.run, m.sim, dt, command.action === 'respawn');
        if (m.run.status === 'running' && m.run.cp > before.cp) options.onCheckpoint?.(m.account.userId);
        if (m.run.status !== before.status || m.run.cp !== before.cp) {
          if (m.run.status === 'finished') options.onFinish?.(m.account.userId, m.id, m.run);
          else m.send({ type: 'run', run: m.run, best: null, record: false, saved: false });
        }
        m.ack = command.seq;
        m.lastCommandAt = t;
      }
    },

    chat(id: string, raw: string) {
      const m = members.get(id);
      if (!m) return;
      const reject = (text: string) => m.send({ type: 'notice', text });
      if (m.account.muted) return reject('Chat kamu sedang dinonaktifkan oleh moderator.');
      const text = cleanText(raw, CHAT_MAX);
      if (!text) return;
      const t = now();
      m.chatTimes = m.chatTimes.filter((at) => t - at < CHAT_WINDOW_MS);
      if (m.chatTimes.length >= CHAT_PER_WINDOW || t - (m.chatTimes.at(-1) ?? -Infinity) < CHAT_GAP_MS) {
        return reject('Terlalu cepat. Tunggu sebentar sebelum mengirim lagi.');
      }
      if (text === m.lastChat && m.chatTimes.length) return reject('Pesan yang sama baru saja dikirim.');
      m.chatTimes.push(t);
      m.lastChat = text;
      const message: ServerMessage = { type: 'chat', from: id, name: m.name, text: censor(text) };
      for (const other of members.values()) if (!separated(m, other)) other.send(message);
    },

    /** Pemain boleh mengklaim relik ini sekarang? (posisi menurut server + belum dimiliki). */
    canClaim(id: string, item: string): 'ok' | 'owned' | 'far' | 'cheating' {
      const m = members.get(id);
      if (!m) return 'far';
      if (isCheating(m.mode)) return 'cheating';
      if (m.items.has(item)) return 'owned';
      return nearestRelic(m.sim)?.id === item ? 'ok' : 'far';
    },
    /** Dipanggil setelah database menyimpan klaim. */
    setItems(id: string, items: string[]) {
      const m = members.get(id);
      if (!m) return;
      m.items = new Set(items.filter(isSecretItem));
      m.send({ type: 'secret', items: [...m.items], boost: boostFor(m.items.size) });
    },
    /** Mode admin sedang aktif (dipakai untuk menolak masuk arena). */
    cheating: (id: string) => { const m = members.get(id); return !!m && isCheating(m.mode); },

    /** Perintah admin. Role dicek dari data akun (database) pada setiap perintah. */
    admin(id: string, action: AdminAction): { kick?: string; audit?: { action: string; detail: Record<string, unknown> } } {
      const m = members.get(id);
      if (!m) return {};
      const deny = (text: string) => { m.send({ type: 'notice', text }); return {}; };
      if (!isAdminRole(m.account.role)) return deny('Perintah ini hanya untuk admin.');
      const resetRun = () => { m.run = newRun(); m.send({ type: 'run', run: m.run, best: null, record: false, saved: false }); };
      const place = (x: number, z: number, y: number) => {
        if (m.sim.activity?.kind === 'arena') return false;
        m.sim = { ...m.sim, x: Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x)), z: Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, z)), y, vy: 0, speed: 0, grounded: false, activity: null };
        resetRun();
        return true;
      };
      switch (action.kind) {
        case 'mode': {
          if (m.sim.activity?.kind === 'arena') return deny('Keluar dari kursi arena dulu.');
          const hiddenBefore = m.mode.hidden;
          m.mode = action.mode;
          if (isCheating(m.mode)) resetRun();
          if (m.mode.hidden !== hiddenBefore) {
            for (const other of members.values()) if (other !== m) other.send(m.mode.hidden ? { type: 'leave', id } : { type: 'join', player: publicFor(other, m) });
          }
          m.send({ type: 'adminMode', mode: m.mode });
          return { audit: { action: 'admin_mode', detail: { ...m.mode } } };
        }
        case 'teleport':
          return place(action.x, action.z, action.y) ? { audit: { action: 'admin_teleport', detail: { x: action.x, z: action.z } } } : deny('Tidak bisa teleport saat duduk di arena.');
        case 'teleportTo': {
          const t = members.get(action.id);
          if (!t || t === m) return deny('Pemain itu sudah tidak ada.');
          return place(t.sim.x + 1.2, t.sim.z, t.sim.y) ? { audit: { action: 'admin_teleport_player', detail: {} } } : deny('Tidak bisa teleport saat duduk di arena.');
        }
        case 'kick': {
          const t = members.get(action.id);
          if (!t || t === m) return deny('Pemain itu sudah tidak ada.');
          if (isAdminRole(t.account.role)) return deny('Tidak bisa mengeluarkan sesama admin.');
          return { kick: action.id, audit: { action: 'admin_kick', detail: { target: t.account.userId } } };
        }
        case 'announce': {
          const text = cleanText(action.text, 300);
          if (!text) return {};
          for (const other of members.values()) other.send({ type: 'notice', text: `📢 Pengumuman admin: ${censor(text)}` });
          return { audit: { action: 'admin_announce', detail: { length: text.length } } };
        }
      }
    },

    setBlocked(id: string, targetId: string, blocked: boolean) {
      const m = members.get(id), target = members.get(targetId);
      if (!m || !target || m === target) return;
      if (blocked) m.blocked.add(target.account.userId); else m.blocked.delete(target.account.userId);
      m.send({ type: 'blocked', id: targetId, blocked });
    },

    /** Mengirim keadaan terbaru ke setiap pemain. Dipanggil berkala oleh server. */
    broadcast() {
      const t = now();
      const states: RemoteState[] = [...members.values()].filter(visible).map((m) => {
        const idle = t - m.lastCommandAt > IDLE_AFTER_MS;
        const sitting = m.sim.activity?.kind === 'sit' || m.sim.activity?.kind === 'arena';
        const round = (v: number) => Math.round(v * 1000) / 1000;
        return {
          id: m.id, x: round(m.sim.x), y: round(m.sim.y), z: round(m.sim.z), yaw: round(m.sim.yaw), distance: round(m.sim.distance),
          anim: idle && !m.sim.activity ? 'idle' : animationOf(m.sim), seatY: sitting ? round(m.sim.y) : null,
        };
      });
      for (const m of members.values()) {
        m.send({ type: 'state', time: t, ack: m.ack, sim: m.sim, players: states.filter((s) => s.id !== m.id) });
      }
    },
  };
}
export type World = ReturnType<typeof createWorld>;
