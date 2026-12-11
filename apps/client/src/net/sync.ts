// Prediksi gerak sendiri dan interpolasi pemain lain.
import { applyCommand, type Command, type Sim } from '../world/actions.ts';
import { effectiveMode } from '../world/secret.ts';
import { NO_ADMIN, type AdminMode } from '../world/adminMode.ts';
import { MAX_COMMANDS, type RemoteState } from './protocol.ts';

const MAX_PENDING = 600;
const SNAP_DISTANCE = 2;

/**
 * Input diterapkan langsung agar terasa responsif. Saat keadaan resmi dari server datang,
 * input yang belum diproses server diputar ulang di atasnya.
 */
export function createPredictor(initial: Sim) {
  let sim = initial;
  let pending: Command[] = [], unsent: Command[] = [];
  const offset = { x: 0, y: 0, z: 0 };
  let mode: AdminMode = NO_ADMIN, boost = 1, running = false;
  const eff = () => effectiveMode(mode, boost, running);

  return {
    get sim() { return sim; },
    /** Mode admin dari server; dipakai untuk prediksi saja, server tetap yang menentukan. */
    setMode(next: AdminMode) { mode = next; },
    /** Boost relik dari server (1 = tanpa boost) dan apakah lintasan parkour sedang berjalan (boost tidak berlaku). */
    setBoost(next: number) { boost = next; },
    setRunning(next: boolean) { running = next; },
    reset(next: Sim) { sim = next; pending = []; unsent = []; offset.x = offset.y = offset.z = 0; },
    /** `online` false: hanya gerak lokal, tidak ada yang diantrekan. */
    apply(command: Command, online: boolean) {
      sim = applyCommand(sim, command, undefined, undefined, eff());
      if (!online) return;
      pending.push(command); unsent.push(command);
      if (pending.length > MAX_PENDING) pending.shift();
      if (unsent.length > MAX_PENDING) unsent.shift();
    },
    takeUnsent(): Command[] { return unsent.splice(0, MAX_COMMANDS); },
    reconcile(official: Sim, ack: number) {
      pending = pending.filter((c) => c.seq > ack);
      const next = pending.reduce((s, c) => applyCommand(s, c, undefined, undefined, eff()), official);
      const dx = sim.x - next.x, dy = sim.y - next.y, dz = sim.z - next.z;
      if (Math.hypot(dx + offset.x, dy + offset.y, dz + offset.z) < SNAP_DISTANCE) { offset.x += dx; offset.y += dy; offset.z += dz; }
      else offset.x = offset.y = offset.z = 0;
      sim = next;
    },
    /** Posisi untuk digambar: koreksi kecil diratakan agar tidak tersentak. */
    view(dt: number): Sim {
      const keep = Math.exp(-dt * 12);
      offset.x *= keep; offset.y *= keep; offset.z *= keep;
      return { ...sim, x: sim.x + offset.x, y: sim.y + offset.y, z: sim.z + offset.z };
    },
  };
}

export const INTERPOLATION_DELAY = 150;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/** Pemain lain digambar sedikit di masa lalu supaya gerak di antara dua pembaruan bisa diperhalus. */
export function createInterpolator(delay = INTERPOLATION_DELAY) {
  let frames: { time: number; players: Map<string, RemoteState> }[] = [];
  let clock: number | null = null; // selisih jam server dan jam lokal

  return {
    reset() { frames = []; clock = null; },
    push(time: number, players: RemoteState[], receivedAt: number) {
      const sample = time - receivedAt;
      clock = clock === null || Math.abs(sample - clock) > 1000 ? sample : clock + (sample - clock) * 0.1;
      frames.push({ time, players: new Map(players.map((p) => [p.id, p])) });
      if (frames.length > 30) frames.shift();
    },
    sample(now: number): Map<string, RemoteState> {
      if (!frames.length || clock === null) return new Map();
      const at = now + clock - delay;
      const i = frames.findIndex((f) => f.time >= at);
      if (i === -1) return frames[frames.length - 1]!.players; // tanpa ekstrapolasi
      if (i === 0) return frames[0]!.players;
      const a = frames[i - 1]!, b = frames[i]!;
      const t = (at - a.time) / (b.time - a.time || 1);
      const out = new Map<string, RemoteState>();
      for (const [id, to] of b.players) {
        const from = a.players.get(id);
        if (!from || Math.hypot(to.x - from.x, to.z - from.z) > 4) { out.set(id, to); continue; } // pindah jauh: jangan meluncur
        out.set(id, {
          ...(t < 0.5 ? from : to),
          x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), z: lerp(from.z, to.z, t),
          yaw: lerpAngle(from.yaw, to.yaw, t), distance: lerp(from.distance, to.distance, t),
        });
      }
      return out;
    },
  };
}
