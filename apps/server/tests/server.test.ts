// Dua client sungguhan lewat WebSocket sungguhan, memakai modul koneksi & prediksi yang dipakai browser.
// Yang ditiru hanya layanan Supabase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createConnection, type ConnectionStatus } from '../../client/src/net/connection.ts';
import { CLOSE, PROTOCOL, type RemoteState, type ServerMessage } from '../../client/src/net/protocol.ts';
import { createInterpolator, createPredictor } from '../../client/src/net/sync.ts';
import { spawnSim, type Command } from '../../client/src/world/actions.ts';
import { startGameServer } from '../src/server.ts';
import { createSupabaseBackend } from '../src/supabase.ts';
import { createFakeBackend } from './fakeBackend.ts';

const ORIGIN = 'http://localhost:5173';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => unknown, label: string, ms = 4000) {
  const end = Date.now() + ms;
  while (!check()) { if (Date.now() > end) throw new Error(`timeout: ${label}`); await sleep(10); }
}
async function boot(extra: { maxPlayers?: number; helloTimeoutMs?: number; heartbeatMs?: number } = {}) {
  const fake = createFakeBackend();
  const server = await startGameServer({ backend: fake.backend, port: 0, origins: [ORIGIN], tickMs: 30, log: () => {}, ...extra });
  return { ...fake, server, url: `ws://localhost:${server.port}` };
}

function player(url: string, token: string) {
  const inbox: ServerMessage[] = [], statuses: ConnectionStatus[] = [];
  const predictor = createPredictor(spawnSim()), remotes = createInterpolator(60);
  let seq = 0, you = '';
  const connection = createConnection({
    url, getToken: async () => token, delays: [50],
    createSocket: (u) => new WebSocket(u, { origin: ORIGIN }) as unknown as globalThis.WebSocket,
    onStatus: (s) => statuses.push(s),
    onMessage(m) {
      inbox.push(m);
      if (m.type === 'welcome') { you = m.you; predictor.reset(m.sim); }
      if (m.type === 'state') { predictor.reconcile(m.sim, m.ack); remotes.push(m.time, m.players, Date.now()); }
    },
  });
  const of = <T extends ServerMessage['type']>(type: T) => inbox.filter((m) => m.type === type) as Extract<ServerMessage, { type: T }>[];
  const other = (id: string): RemoteState | undefined => of('state').at(-1)?.players.find((p) => p.id === id);
  /** Meniru loop game: satu perintah per 16 ms, dikirim berkelompok. */
  async function play(ms: number, input: Partial<Command> = {}) {
    let action = input.action;
    const end = Date.now() + ms;
    let last = Date.now();
    while (Date.now() < end) {
      await sleep(16);
      const t = Date.now(), dt = (t - last) / 1000; last = t;
      predictor.apply({ moveX: 0, moveY: 0, run: false, jump: false, yaw: 0, ...input, action, seq: ++seq, dt }, true);
      action = undefined;
      const commands = predictor.takeUnsent();
      if (commands.length) connection.send({ type: 'input', commands });
    }
  }
  return { connection, inbox, statuses, of, other, play, predictor, remotes, id: () => you, ready: () => until(() => you, `welcome ${token}`) };
}

test('dua client: saling melihat jalan, lari, lompat, emote, duduk, chat, dan keluar', async () => {
  const { server, url } = await boot();
  const a = player(url, 'ali'); await a.ready();
  const b = player(url, 'siti'); await b.ready();
  try {
    await until(() => a.of('join').length && b.other(a.id()) && a.other(b.id()), 'saling melihat');
    assert.equal(b.of('welcome')[0]!.players[0]!.look.gender, 'ikhwan');
    assert.equal(a.of('join')[0]!.player.look.gender, 'akhwat');
    const start = b.other(a.id())!.z;
    const seen = new Set<string>();
    const watch = setInterval(() => seen.add(b.other(a.id())?.anim ?? ''), 10);
    await a.play(700, { moveY: 1 });
    await a.play(500, { moveY: 1, run: true });
    await a.play(100, { jump: true });
    await a.play(900);
    await until(() => b.other(a.id())!.anim === 'idle', 'berhenti');
    clearInterval(watch);
    for (const anim of ['walk', 'run', 'jump', 'idle']) assert.ok(seen.has(anim), `B melihat ${anim} (${[...seen]})`);
    const there = b.other(a.id())!;
    assert.ok(there.z - start > 3, `A berpindah di layar B: ${there.z - start}`);
    // Prediksi A cocok dengan hitungan resmi server.
    const official = server.world.simOf(a.id())!;
    assert.ok(Math.hypot(a.predictor.sim.x - official.x, a.predictor.sim.z - official.z) < 0.05);
    assert.ok(Math.abs(there.z - official.z) < 0.01);
    assert.ok(b.remotes.sample(Date.now()).has(a.id()));

    await a.play(300, { action: 'salam' });
    await until(() => b.other(a.id())!.anim === 'salam', 'emote');
    await b.play(300, { action: 'sit' });
    await until(() => a.other(b.id())!.anim === 'sit' && a.other(b.id())!.seatY === 0, 'duduk');
    await b.play(300, { action: 'stand' });
    await until(() => a.other(b.id())!.seatY === null, 'berdiri');

    a.connection.send({ type: 'chat', text: 'Assalamualaikum' });
    await until(() => b.of('chat').length, 'chat');
    assert.deepEqual([b.of('chat')[0]!.name, b.of('chat')[0]!.text], ['ali_01', 'Assalamualaikum']);
    assert.ok(!JSON.stringify([...a.inbox, ...b.inbox]).includes('account-'), 'ID akun tidak bocor');

    a.connection.close();
    await until(() => b.of('leave').some((m) => m.id === a.id()), 'leave');
    assert.equal(server.world.size(), 1);
  } finally { a.connection.close(); b.connection.close(); await server.close(); }
});

test('blokir dan laporan: ID akun ditentukan server, token harus milik sendiri', async () => {
  const { server, url, log } = await boot();
  const a = player(url, 'ali'); await a.ready();
  const b = player(url, 'siti'); await b.ready();
  try {
    await until(() => a.of('join').length, 'join');
    b.connection.send({ type: 'block', id: a.id(), blocked: true, token: 'umar' });
    await until(() => b.of('notice').length, 'token orang lain');
    assert.match(b.of('notice')[0]!.text, /Sesi tidak valid/);
    assert.equal(log.length, 0);
    b.connection.send({ type: 'block', id: a.id(), blocked: true, token: 'siti#2' });
    await until(() => b.of('blocked').length, 'blocked');
    a.connection.send({ type: 'chat', text: 'kamu dengar?' });
    await until(() => a.of('chat').length, 'chat sendiri');
    await sleep(150);
    assert.equal(b.of('chat').length, 0);
    assert.deepEqual(log[0], ['block', 'siti#2', 'account-siti', 'account-ali', true]);
    for (let i = 0; i < 5; i++) b.connection.send({ type: 'report', id: a.id(), reason: 'harassment', details: ' tes‮ ', token: 'siti' });
    await until(() => b.of('notice').filter((n) => /Laporan terkirim|Batas laporan/.test(n.text)).length === 5, 'laporan');
    assert.equal(log.filter((l) => (l as string[])[0] === 'report').length, 3, 'dibatasi 3');
    assert.deepEqual(log[1], ['report', 'siti', 'account-siti', 'account-ali', 'harassment', 'tes']);
    b.connection.send({ type: 'report', id: 'tidak-ada', reason: 'other', details: '', token: 'siti' });
    await until(() => b.of('notice').some((n) => /tidak ada/.test(n.text)), 'target palsu');
  } finally { a.connection.close(); b.connection.close(); await server.close(); }
});

test('penolakan: token salah, diban, belum punya karakter; satu akun satu koneksi', async () => {
  const { server, url } = await boot();
  const open: ReturnType<typeof player>[] = [];
  try {
    for (const [token, pattern] of [['palsu', /menolak sesi/], ['ban', /diblokir/], ['baru', /Karakter/]] as const) {
      const p = player(url, token); open.push(p);
      await until(() => p.statuses.some((s) => s.state === 'stopped'), token);
      const last = p.statuses.at(-1)!;
      assert.ok(last.state === 'stopped' && pattern.test(last.reason), token);
      assert.equal(p.of('welcome').length, 0);
    }
    const first = player(url, 'ali'); open.push(first); await first.ready();
    const second = player(url, 'ali'); open.push(second); await second.ready();
    await until(() => first.statuses.at(-1)!.state === 'stopped', 'digantikan');
    await sleep(200);
    assert.equal(server.world.size(), 1, 'tidak saling merebut berulang');
    assert.equal(second.statuses.at(-1)!.state, 'online');
  } finally { open.forEach((p) => p.connection.close()); await server.close(); }
});

test('sambung ulang otomatis setelah server hidup kembali', async () => {
  const first = await boot();
  const port = first.server.port;
  const a = player(first.url, 'ali'); await a.ready();
  await first.server.close();
  await until(() => a.statuses.at(-1)!.state === 'reconnecting', 'reconnecting');
  assert.equal(a.connection.isOnline(), false);
  assert.equal(a.connection.send({ type: 'chat', text: 'x' }), false);
  const fake = createFakeBackend();
  const again = await startGameServer({ backend: fake.backend, port, origins: [ORIGIN], tickMs: 30, log: () => {} });
  try {
    await until(() => a.connection.isOnline(), 'online lagi');
    assert.equal(a.of('welcome').length, 2);
  } finally { a.connection.close(); await again.close(); }
});

test('ketahanan: origin asing, pesan rusak/besar/banjir, sebelum hello, dan server penuh', async () => {
  const { server, url } = await boot({ maxPlayers: 1, helloTimeoutMs: 300 });
  const closeCode = (socket: WebSocket) => new Promise<number>((r) => { socket.on('close', (c) => r(c)); socket.on('error', () => {}); });
  const raw = async (origin = ORIGIN) => {
    const socket = new WebSocket(url, { origin });
    const code = closeCode(socket);
    await new Promise<void>((r) => { socket.once('open', () => r()); socket.once('error', () => r()); });
    return { socket, code };
  };
  try {
    const foreign = await raw('http://jahat.example');
    assert.notEqual(foreign.socket.readyState, WebSocket.OPEN);
    const garbage = await raw(); garbage.socket.send('bukan json'); assert.equal(await garbage.code, 1008);
    const huge = await raw(); huge.socket.send('x'.repeat(40_000)); assert.equal(await huge.code, 1009);
    const flood = await raw(); for (let i = 0; i < 400; i++) flood.socket.send(JSON.stringify({ type: 'chat', text: 'x' })); assert.equal(await flood.code, 1008);
    const silent = await raw(); assert.equal(await silent.code, CLOSE.unauthorized);
    // Pesan permainan sebelum hello diabaikan.
    const early = await raw(); early.socket.send(JSON.stringify({ type: 'input', commands: [{ seq: 1, dt: 0.1, moveX: 0, moveY: 1, run: false, jump: false, yaw: 0 }] }));
    await sleep(100); assert.equal(server.world.size(), 0); early.socket.close(); await early.code;
    const a = player(url, 'ali'); await a.ready();
    const b = new WebSocket(url, { origin: ORIGIN }); const full = closeCode(b);
    b.on('open', () => b.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL, token: 'siti' })));
    assert.equal(await full, CLOSE.full);
    const old = await raw(); old.socket.send(JSON.stringify({ type: 'hello', protocol: 99, token: 'siti' })); assert.equal(await old.code, CLOSE.outdated);
    assert.equal(((await (await fetch(`http://localhost:${server.port}/health`)).json()) as { players: number }).players, 1);
    a.connection.close();
  } finally { await server.close(); }
});

test('perangkat sibuk: pesan jadi tanda hidup walau pong terlambat; koneksi yang benar-benar diam diputus', async () => {
  const { server, url } = await boot({ heartbeatMs: 100 });
  const join = async (token: string) => {
    // autoPong dimatikan: meniru browser yang tidak sempat menjawab ping.
    const socket = new WebSocket(url, { origin: ORIGIN, autoPong: false });
    let code = 0;
    socket.on('close', (c) => { code = c; });
    socket.on('error', () => {});
    await new Promise<void>((r) => socket.once('open', () => r()));
    socket.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL, token }));
    return { socket, closed: () => code };
  };
  try {
    const busy = await join('ali'), silent = await join('siti');
    await until(() => server.world.size() === 2, 'keduanya masuk');
    let seq = 0;
    const talk = setInterval(() => busy.socket.send(JSON.stringify({ type: 'input', commands: [{ seq: ++seq, dt: 0.05, moveX: 0, moveY: 0, run: false, jump: false, yaw: 0 }] })), 50);
    await until(() => silent.closed(), 'yang diam diputus');
    await sleep(500);
    clearInterval(talk);
    assert.equal(busy.closed(), 0, 'yang masih mengirim pesan tidak diputus');
    assert.equal(server.world.size(), 1);
    await until(() => busy.closed(), 'setelah ikut diam, diputus juga');
  } finally { await server.close(); }
});

test('pesan tertahan yang tiba sekaligus tidak memutus pemain', async () => {
  const { server, url } = await boot();
  const a = player(url, 'ali'); await a.ready();
  try {
    // Sekitar delapan detik pesan gerak normal (15/detik) yang datang dalam satu ledakan.
    for (let seq = 1; seq <= 120; seq++) a.connection.send({ type: 'input', commands: [{ seq, dt: 0.016, moveX: 0, moveY: 0, run: false, jump: false, yaw: 0 }] });
    await sleep(300);
    assert.equal(a.connection.isOnline(), true);
    assert.deepEqual(a.statuses.map((s) => s.state), ['connecting', 'online']);
    assert.equal(server.world.size(), 1);
  } finally { a.connection.close(); await server.close(); }
});

test('akses Supabase: publishable key + token pemain, ID dari server Auth, ban dan karakter diperiksa', async () => {
  const calls: { url: string; headers: Record<string, string>; method: string; body?: string }[] = [];
  const uid = '11111111-1111-1111-1111-111111111111';
  let sanctions: unknown[] = [], characters: unknown[] = [{ gender: 'akhwat' }];
  const fakeFetch = (async (input: string, init: RequestInit) => {
    calls.push({ url: input, headers: init.headers as Record<string, string>, method: init.method!, body: init.body as string });
    const path = new URL(input).pathname;
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (path === '/auth/v1/user') return (init.headers as Record<string, string>).authorization === 'Bearer baik' ? reply({ id: uid }) : reply({}, 401);
    if (init.method === 'POST') return new Response(null, { status: path.endsWith('user_blocks') ? 409 : 201 });
    return reply(path.endsWith('profiles') ? [{ username: 'siti' }] : path.endsWith('/characters') ? characters
      : path.endsWith('character_customizations') ? [{ outfit: { dress: 'abaya', head: 'khimar', top: 'palsu' }, colors: {} }]
      : path.endsWith('sanctions') ? sanctions : []);
  }) as unknown as typeof fetch;
  const backend = createSupabaseBackend({ url: 'https://x.supabase.co', key: 'sb_publishable_k', fetch: fakeFetch });
  assert.deepEqual(await backend.load('jelek'), { ok: false, reason: 'unauthorized' });
  assert.equal(calls.length, 1, 'token ditolak: tidak ada query lain');
  const ok = await backend.load('baik');
  assert.ok(ok.ok && ok.account.userId === uid && ok.account.look.outfit.dress === 'abaya' && !ok.account.look.outfit.top && !ok.account.muted);
  for (const c of calls.slice(1)) assert.deepEqual([c.headers.apikey, c.headers.authorization], ['sb_publishable_k', 'Bearer baik']);
  sanctions = [{ kind: 'ban', expires_at: '2000-01-01' }, { kind: 'mute', expires_at: null }];
  const muted = await backend.load('baik');
  assert.ok(muted.ok && muted.account.muted);
  sanctions = [{ kind: 'ban', expires_at: null }];
  assert.deepEqual(await backend.load('baik'), { ok: false, reason: 'banned' });
  sanctions = []; characters = [];
  assert.deepEqual(await backend.load('baik'), { ok: false, reason: 'noCharacter' });
  await backend.setBlocked('baik', uid, uid, true); // 409 = sudah diblokir
  await backend.report('baik', uid, uid, 'other', '');
  assert.deepEqual(JSON.parse(calls.at(-1)!.body!), { reporter_id: uid, reported_id: uid, reason: 'other', details: null });
});
