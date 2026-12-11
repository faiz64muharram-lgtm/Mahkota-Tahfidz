// Lapisan WebSocket: autentikasi, batas ukuran dan laju, lalu meneruskan ke dunia.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { createArenas, type ArenaStore, type Timings } from './arena.ts';
import { cleanText } from '../../client/src/net/chatFilter.ts';
import { CLOSE, PROTOCOL, type ServerMessage } from '../../client/src/net/protocol.ts';
import type { Backend } from './supabase.ts';
import { parseMessage } from './validate.ts';
import { createWorld } from './world.ts';
import { courseById, MIN_PLAUSIBLE_SECONDS, type Run } from '../../client/src/world/parkour.ts';

export interface ServerOptions {
  backend: Backend;
  port: number;
  /** Alamat halaman game yang boleh menyambung. */
  origins: string[];
  maxPlayers?: number;
  tickMs?: number;
  helloTimeoutMs?: number;
  heartbeatMs?: number;
  /** Tanpa ini arena tidak aktif; sisanya tetap berjalan. */
  arena?: ArenaService;
  arenaTimings?: Partial<Timings>;
  /** Jeda memeriksa ulang bila arena belum siap (misalnya bank soal baru diisi). */
  arenaRetryMs?: number;
  log?: (text: string) => void;
}

export interface ArenaService {
  store: ArenaStore;
  /** Menutup pertandingan yang tertinggal. Hanya dipanggil sekali, sebelum arena pertama kali dibuka. */
  cancelOpenMatches(): Promise<number>;
  readiness(): Promise<{ ready: boolean; reason: string }>;
  /** Rekor parkour pribadi. Hanya server yang boleh menulis. */
  /** Memajukan quest harian + XP. Hanya server yang boleh memanggil. */
  questEvent?(userId: string, event: 'parkour_checkpoint' | 'parkour_finish' | 'arena_played' | 'arena_won'): Promise<void>;
  /** Menyimpan relik ruang rahasia (sekali per akun); mengembalikan semua relik akun ini. */
  claimSecret?(userId: string, item: string): Promise<string[]>;
  recordParkour?(userId: string, course: string, seconds: number): Promise<{ bestSeconds: number; improved: boolean }>;
}

const ARENA_ACTIONS_PER_10S = 12;
const MAX_PAYLOAD = 16 * 1024;
// Ember token: rata-rata 60 pesan/detik, dengan ruang untuk pesan tertahan yang tiba sekaligus
// (jaringan HP tersendat atau server sibuk). Client normal mengirim sekitar 15/detik.
const MESSAGES_PER_SECOND = 60;
const MESSAGE_BURST = 180;
// Jumlah periode ping berturut-turut tanpa tanda hidup sebelum koneksi dianggap mati.
const MISSED_HEARTBEATS = 2;
const MAX_BUFFERED = 256 * 1024;
const REPORTS_PER_WINDOW = 3;
const REPORT_WINDOW_MS = 10 * 60_000;
const BLOCKS_PER_MINUTE = 20;

export async function startGameServer(options: ServerOptions) {
  const maxPlayers = options.maxPlayers ?? 50;
  const log = options.log ?? ((t: string) => console.log(t));
  const quest = (userId: string, event: 'parkour_checkpoint' | 'parkour_finish' | 'arena_played' | 'arena_won') => {
    void options.arena?.questEvent?.(userId, event).catch((error) => log(`quest gagal dicatat: ${error instanceof Error ? error.message : 'kesalahan'}`));
  };
  async function finishRun(userId: string, memberId: string, run: Run) {
    const unsaved: ServerMessage = { type: 'run', run, best: null, record: false, saved: false };
    const service = options.arena;
    if (!service?.recordParkour || run.seconds < MIN_PLAUSIBLE_SECONDS) return world.send(memberId, unsaved);
    if (!courseById(run.course)) return world.send(memberId, unsaved);
    try {
      const result = await service.recordParkour(userId, run.course, run.seconds);
      quest(userId, 'parkour_finish');
      world.send(memberId, { type: 'run', run, best: result.bestSeconds, record: result.improved, saved: true });
    } catch (error) {
      log(`rekor parkour gagal disimpan: ${error instanceof Error ? error.message : 'kesalahan'}`);
      world.send(memberId, unsaved);
    }
  }
  const world = createWorld({ newId: () => randomUUID().slice(0, 12), onFinish: (userId, memberId, run) => void finishRun(userId, memberId, run), onCheckpoint: (userId) => quest(userId, 'parkour_checkpoint') });
  const sockets = new Map<string, WebSocket>();
  const reports = new Map<string, number[]>();
  const blockActions = new Map<string, number[]>();
  let pending = 0;
  const arenaActions = new Map<string, number[]>();
  const arenaSummary = (): ServerMessage => ({ type: 'arenas', ...arenas.status(), list: arenas.summary() });
  const arenas = createArenas({
    world, log, timings: options.arenaTimings,
    onSaved: (rows) => { for (const r of rows) { quest(r.userId, 'arena_played'); if (r.result === 'win') quest(r.userId, 'arena_won'); } }, store: options.arena?.store ?? null, newMatchId: () => randomUUID(),
    onChange: () => world.sendAll(arenaSummary()),
  });
  function removeFromWorld(memberId: string) {
    arenas.disconnect(memberId);
    world.leave(memberId);
  }

  let closed = false, cleaned = false;
  let arenaTimer: ReturnType<typeof setTimeout> | undefined;
  let lastReason = '';
  async function openArenas() {
    const service = options.arena!;
    let result: { ready: boolean; reason: string };
    try {
      result = await service.readiness();
      if (result.ready && !cleaned) {
        const count = await service.cancelOpenMatches();
        cleaned = true;
        if (count) log(`${count} pertandingan yang tertinggal dibatalkan`);
      }
    } catch (error) {
      log(`arena belum bisa dibuka: ${error instanceof Error ? error.message : 'kesalahan'}`);
      result = { ready: false, reason: 'Arena belum bisa terhubung ke database. Lihat terminal server.' };
    }
    if (closed) return;
    arenas.setStatus(result.ready, result.ready ? '' : result.reason);
    if (result.reason !== lastReason) log(result.ready ? 'Arena aktif.' : `Arena belum aktif: ${result.reason}`);
    lastReason = result.reason;
    if (!result.ready) arenaTimer = setTimeout(() => void openArenas(), options.arenaRetryMs ?? 30_000);
  }

  /** True bila masih dalam batas; sekaligus mencatat pemakaian. */
  function allow(store: Map<string, number[]>, key: string, max: number, windowMs: number) {
    const t = Date.now(), recent = (store.get(key) ?? []).filter((at) => t - at < windowMs);
    const ok = recent.length < max;
    if (ok) recent.push(t);
    store.set(key, recent);
    return ok;
  }

  const http = createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, players: world.size() })); }
    res.writeHead(404); res.end();
  });
  const wss = new WebSocketServer({
    server: http, maxPayload: MAX_PAYLOAD, perMessageDeflate: false,
    verifyClient: ({ origin }: { origin?: string }) => !!origin && options.origins.includes(origin),
  });

  wss.on('connection', (socket) => {
    if (pending >= maxPlayers) return socket.close(CLOSE.full, 'penuh');
    pending++;
    let waiting = true;
    const settle = () => { if (waiting) { waiting = false; pending--; } };
    let state: 'new' | 'joining' | 'joined' = 'new';
    let id = '', userId = '', sessionToken = '';
    let allowance = MESSAGE_BURST, refilledAt = Date.now();
    let missed = 0;
    const helloTimer = setTimeout(() => socket.close(CLOSE.unauthorized, 'tidak ada hello'), options.helloTimeoutMs ?? 10_000);
    const send = (message: ServerMessage) => {
      if (socket.readyState !== socket.OPEN) return;
      // Koneksi lambat: lewati keadaan lama daripada menumpuk antrean.
      if (message.type === 'state' && socket.bufferedAmount > MAX_BUFFERED) return;
      socket.send(JSON.stringify(message));
    };
    // Perangkat yang sibuk bisa terlambat menjawab ping. Pesan apa pun juga tanda hidup.
    const heartbeat = setInterval(() => {
      if (missed >= MISSED_HEARTBEATS) {
        log(`koneksi ${id || 'tanpa nama'} tidak memberi tanda hidup; diputus`);
        return socket.terminate();
      }
      missed++;
      socket.ping();
    }, options.heartbeatMs ?? 15_000);
    socket.on('pong', () => { missed = 0; });
    socket.on('error', () => socket.terminate());
    socket.on('close', (code, reason) => {
      clearTimeout(helloTimer); clearInterval(heartbeat); settle();
      if (id && sockets.get(id) === socket) { sockets.delete(id); removeFromWorld(id); log(`keluar ${id}, kode ${code} ${String(reason)} (${world.size()} pemain)`); }
    });

    socket.on('message', async (data, isBinary) => {
      const t = Date.now();
      missed = 0;
      allowance = Math.min(MESSAGE_BURST, allowance + ((t - refilledAt) / 1000) * MESSAGES_PER_SECOND);
      refilledAt = t;
      if (--allowance < 0) return socket.close(1008, 'terlalu banyak pesan');
      const message = isBinary ? null : parseMessage(String(data));
      if (!message) return socket.close(1008, 'pesan tidak valid');
      try {
        if (message.type === 'hello') {
          if (state !== 'new') return;
          state = 'joining';
          if (message.protocol !== PROTOCOL) return socket.close(CLOSE.outdated, 'versi berbeda');
          const result = await options.backend.load(message.token);
          clearTimeout(helloTimer);
          if (socket.readyState !== socket.OPEN) return;
          if (!result.ok) return socket.close(CLOSE[result.reason], result.reason);
          userId = result.account.userId;
          sessionToken = message.token;
          // Satu akun satu koneksi: yang baru menggantikan yang lama.
          const oldId = world.memberIdFor(userId);
          if (oldId) {
            const old = sockets.get(oldId);
            sockets.delete(oldId); removeFromWorld(oldId);
            old?.close(CLOSE.replaced, 'masuk dari tempat lain');
          }
          if (world.size() >= maxPlayers) return socket.close(CLOSE.full, 'penuh');
          settle();
          state = 'joined';
          id = world.join(result.account, send);
          sockets.set(id, socket);
          send(arenaSummary());
          arenas.reattach(userId, id);
          log(`masuk ${id} (${world.size()} pemain)`);
          return;
        }
        if (state !== 'joined' || sockets.get(id) !== socket) return;
        if (message.type === 'input') return world.input(id, message.commands);
        if (message.type === 'chat') return world.chat(id, message.text);
        if (message.type === 'arenaAnswer') return arenas.answer(id, message.matchId, message.round, message.choice);
        if (message.type === 'admin') {
          const result = world.admin(id, message.action);
          if (result.kick) {
            const victim = sockets.get(result.kick);
            send({ type: 'notice', text: 'Pemain dikeluarkan.' });
            victim?.close(CLOSE.kicked, 'dikeluarkan admin');
          }
          if (result.audit) void options.backend.audit(sessionToken, result.audit.action, result.audit.detail);
          return;
        }
        if (message.type === 'claimSecret') {
          const verdict = world.canClaim(id, message.item);
          if (verdict === 'owned') return send({ type: 'notice', text: 'Relik ini sudah kamu ambil.' });
          if (verdict === 'cheating') return send({ type: 'notice', text: 'Matikan mode admin dulu.' });
          if (verdict !== 'ok') return send({ type: 'notice', text: 'Kamu harus berdiri dekat relik di ruang rahasia.' });
          const service = options.arena;
          if (!service?.claimSecret) return send({ type: 'notice', text: 'Penyimpanan relik belum aktif di server ini, jadi belum bisa diklaim.' });
          if (!allow(arenaActions, userId, ARENA_ACTIONS_PER_10S, 10_000)) return send({ type: 'notice', text: 'Terlalu sering. Tunggu sebentar.' });
          void service.claimSecret(userId, message.item).then((items) => { world.setItems(id, items); send({ type: 'notice', text: 'Relik diambil! Kecepatan larimu bertambah.' }); })
            .catch((error) => { log(`klaim relik gagal: ${error instanceof Error ? error.message : 'kesalahan'}`); send({ type: 'notice', text: 'Relik gagal disimpan. Pastikan migration 013 sudah dijalankan.' }); });
          return;
        }
        if (message.type === 'arenaJoin' && world.cheating(id)) return send({ type: 'notice', text: 'Matikan mode admin dulu sebelum masuk arena.' });
        if (message.type === 'arenaJoin' || message.type === 'arenaLeave') {
          if (!allow(arenaActions, userId, ARENA_ACTIONS_PER_10S, 10_000)) return send({ type: 'notice', text: 'Terlalu sering. Tunggu sebentar.' });
          return message.type === 'arenaJoin' ? arenas.join(id, message.arena) : arenas.leave(id);
        }

        const target = world.userIdOf(message.id);
        if (!target || target === userId) return send({ type: 'notice', text: 'Pemain itu sudah tidak ada.' });
        if (message.type === 'block') {
          if (!allow(blockActions, userId, BLOCKS_PER_MINUTE, 60_000)) return send({ type: 'notice', text: 'Terlalu sering. Coba lagi nanti.' });
          // Token dikirim ulang (bisa sudah diperbarui) dan harus tetap milik akun yang sama.
          if ((await options.backend.verify(message.token)) !== userId) return send({ type: 'notice', text: 'Sesi tidak valid. Masuk ulang.' });
          await options.backend.setBlocked(message.token, userId, target, message.blocked);
          world.setBlocked(id, message.id, message.blocked);
          return send({ type: 'notice', text: message.blocked ? 'Pemain diblokir.' : 'Blokir dibuka.' });
        }
        if (!allow(reports, userId, REPORTS_PER_WINDOW, REPORT_WINDOW_MS)) return send({ type: 'notice', text: 'Batas laporan tercapai. Coba lagi nanti.' });
        if ((await options.backend.verify(message.token)) !== userId) return send({ type: 'notice', text: 'Sesi tidak valid. Masuk ulang.' });
        await options.backend.report(message.token, userId, target, message.reason, cleanText(message.details, 500));
        send({ type: 'notice', text: 'Laporan terkirim. Terima kasih.' });
      } catch (error) {
        log(`gagal memproses ${message.type}: ${error instanceof Error ? error.message : 'kesalahan'}`);
        if (message.type === 'hello') socket.close(1011, 'layanan akun bermasalah');
        else send({ type: 'notice', text: 'Gagal diproses server. Coba lagi.' });
      }
    });
  });

  const ticker = setInterval(() => { arenas.tick(); world.broadcast(); }, options.tickMs ?? 66);
  await new Promise<void>((resolve, reject) => { http.once('error', reject); http.listen(options.port, () => resolve()); });
  const address = http.address();
  if (options.arena) void openArenas();
  else arenas.setStatus(false, 'Arena belum aktif: server game belum diberi secret key (lihat docs/PHASE6.md).');

  return {
    port: typeof address === 'object' && address ? address.port : options.port,
    world,
    arenas,
    async close() {
      closed = true;
      clearInterval(ticker); clearTimeout(arenaTimer);
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((r) => wss.close(() => r()));
      await new Promise<void>((r) => http.close(() => r()));
    },
  };
}
