// Aturan pertandingan (jam dan database tiruan), dua client WebSocket sungguhan, dan akses database arena.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { ARENAS, CHAIR_TOP, chair } from '../../client/src/arena/layout.ts';
import { ROUNDS, type MatchView } from '../../client/src/arena/types.ts';
import { createConnection } from '../../client/src/net/connection.ts';
import type { ClientMessage, ServerMessage } from '../../client/src/net/protocol.ts';
import { applyCommand, sitAtArena, spawnSim, type Command } from '../../client/src/world/actions.ts';
import { createArenas, decideWinner, type ArenaWorld } from '../src/arena.ts';
import { createArenaService } from '../src/arenaStore.ts';
import { resolveConfig } from '../src/config.ts';
import { startGameServer, type ArenaService } from '../src/server.ts';
import { parseMessage } from '../src/validate.ts';
import { createFakeArenaStore, fakeQuestions } from './fakeArenaStore.ts';
import { createFakeBackend } from './fakeBackend.ts';

const flush = () => new Promise((r) => setImmediate(r));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ANSWERS = fakeQuestions().map((q) => q.answer);

function seededRandom(seed: number) {
  let x = seed;
  return () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

function setup(options: { retry?: number[] } = {}) {
  const fake = createFakeArenaStore();
  let clock = 1000, ids = 0;
  const inbox = new Map<string, ServerMessage[]>();
  const players = new Map<string, { userId: string; name: string; x: number; z: number }>();
  const seats: string[] = [], released: string[] = [];
  const world: ArenaWorld = {
    playerOf: (id) => players.get(id) ?? null,
    send: (id, m) => { (inbox.get(id) ?? inbox.set(id, []).get(id)!).push(structuredClone(m)); },
    seatAt: (id, arena, seat) => seats.push(`${id}:${arena}:${seat}`),
    release: (id) => released.push(id),
  };
  const arenas = createArenas({
    world, store: fake.store, newMatchId: () => `m${++ids}`, onChange: () => {}, now: () => clock, random: seededRandom(7),
    timings: { saveRetryMs: options.retry ?? [1, 1] },
  });
  arenas.setStatus(true, '');
  const add = (id: string, user = id, arena = 1) => players.set(id, { userId: user, name: user.toUpperCase(), x: ARENAS[arena - 1]!.x, z: ARENAS[arena - 1]!.z });
  const view = (id: string): MatchView | null => {
    const m = (inbox.get(id) ?? []).filter((x) => x.type === 'match').at(-1);
    return m?.type === 'match' ? m.match : null;
  };
  const notice = (id: string) => (inbox.get(id) ?? []).filter((x) => x.type === 'notice').at(-1);
  async function pass(ms: number) { clock += ms; arenas.tick(); await flush(); }
  async function begin() {
    add('a'); add('b');
    arenas.join('a', 1); arenas.join('b', 1);
    await flush();
    await pass(4000);
    assert.equal(view('a')!.phase, 'question');
  }
  const correctIndex = (id: string) => view(id)!.question!.options.indexOf(ANSWERS[view(id)!.round - 1]!);
  const say = (id: string, right: boolean, after = 0) => {
    clock += after;
    const v = view(id)!, right_ = correctIndex(id);
    arenas.answer(id, v.matchId, v.round, right ? right_ : (right_ + 1) % 4);
  };
  /** Menjalankan ronde dari "question" sampai ronde berikutnya. null = tidak menjawab. */
  async function round(a: boolean | null, b: boolean | null, gapA = 1000, gapB = 1000) {
    if (a !== null) say('a', a, gapA);
    if (b !== null) say('b', b, gapB);
    if (a === null || b === null) await pass(45_000);
    await pass(7000);
  }
  return { ...fake, arenas, inbox, seats, released, players, add, view, notice, pass, begin, say, round };
}

test('urutan penentuan pemenang: benar terbanyak, waktu jawaban benar, total waktu, lalu seri', () => {
  const s = (correct: number, correctMs: number, totalMs: number) => ({ correct, correctMs, totalMs });
  assert.equal(decideWinner(s(3, 90_000, 90_000), s(2, 1000, 1000)), 0);
  assert.equal(decideWinner(s(2, 9000, 9000), s(2, 8000, 20_000)), 1);
  assert.equal(decideWinner(s(2, 9000, 12_000), s(2, 9000, 13_000)), 0);
  assert.equal(decideWinner(s(2, 9000, 12_000), s(2, 9000, 12_000)), null);
  assert.equal(decideWinner(s(0, 0, 100), s(0, 0, 90_000)), null, 'tanpa jawaban benar tidak ada pemenang');
});

test('pertandingan penuh: jawaban benar tidak pernah terkirim sebelum ronde ditutup, hanya pemenang dapat 30', async () => {
  const t = setup();
  await t.begin();
  for (let r = 1; r <= ROUNDS; r++) {
    const v = t.view('b')!;
    assert.equal(v.round, r);
    assert.equal(v.reveal, null);
    t.say('a', true, 1000);
    // A sudah menjawab; B belum. Tidak ada pesan yang memuat jawaban atau nomor ayat ronde ini.
    for (const id of ['a', 'b']) {
      const last = JSON.stringify(t.view(id));
      // Pilihan A–D memang memuat jawaban, tetapi tanpa penanda mana yang benar, tanpa nomor ayat.
      assert.ok(!last.includes('"answer"') && !last.includes('"ayah"') && last.includes('"reveal":null'), `bocor ke ${id}: ${last}`);
      const options = t.view(id)!.question!.options;
      assert.equal(new Set(options).size, 4);
      assert.ok(options.includes(ANSWERS[r - 1]!));
      assert.equal(t.view(id)!.players[0]!.correct, r - 1, 'benar/salah belum diumumkan');
    }
    t.say('b', r === 1, 500);
    assert.equal(t.view('b')!.phase, 'reveal');
    assert.equal(t.view('b')!.reveal!.answer, ANSWERS[r - 1]);
    await t.pass(7000);
  }
  await flush();
  assert.equal(t.view('a')!.outcome!.kind, 'win');
  assert.equal(t.view('a')!.outcome!.points, 30);
  assert.equal(t.view('b')!.outcome!.kind, 'loss');
  assert.equal(t.view('b')!.outcome!.points, 0);
  assert.equal(t.finished.length, 1);
  assert.deepEqual(t.finished[0]!.rows.map((r) => [r.userId, r.correct, r.result, r.points]), [['a', 5, 'win', 30], ['b', 1, 'loss', 0]]);
  assert.deepEqual(t.finished[0]!.rows[0]!.juz, [28, 29, 30]);
  await t.pass(15_000);
  assert.equal(t.view('a'), null);
  assert.deepEqual(t.released.sort(), ['a', 'b']);
  assert.equal(t.arenas.summary()[0]!.phase, 'empty');
});

test('seri bila tidak ada yang benar; jawaban benar sama banyak dimenangkan yang lebih cepat', async () => {
  const none = setup();
  await none.begin();
  for (let r = 0; r < ROUNDS; r++) await none.round(false, null);
  await flush();
  assert.equal(none.view('a')!.outcome!.kind, 'draw');
  assert.ok(none.finished[0]!.rows.every((r) => r.result === 'draw' && r.points === 0));

  const fast = setup();
  await fast.begin();
  // Urutan kirim: A dulu, 1 dtk; B menyusul 3 dtk kemudian.
  for (let r = 0; r < ROUNDS; r++) await fast.round(true, true, 1000, 3000);
  await flush();
  assert.equal(fast.finished[0]!.winner, 'a');
  assert.deepEqual(fast.finished[0]!.rows.map((r) => r.timeMs), [5000, 20_000]);
});

test('kecurangan diabaikan: jawaban kedua, ronde/pertandingan salah, terlambat, bukan peserta, duduk ganda', async () => {
  const t = setup();
  await t.begin();
  const { matchId } = t.view('a')!;
  const right = t.view('a')!.question!.options.indexOf(ANSWERS[0]!);
  t.arenas.answer('a', 'm-palsu', 1, right);
  t.arenas.answer('a', matchId, 2, right);
  t.arenas.answer('a', matchId, 1, 9); // di luar A–D
  t.arenas.answer('a', matchId, 1, -1);
  t.arenas.answer('a', matchId, 1, 1.5);
  assert.equal(t.view('a')!.players[0]!.answered, false);
  assert.equal(t.view('a')!.players[0]!.answered, false, 'pilihan tidak valid tidak dihitung');
  t.arenas.answer('a', matchId, 1, (right + 1) % 4);
  t.arenas.answer('a', matchId, 1, right); // tidak boleh memperbaiki
  t.add('c');
  t.arenas.answer('c', matchId, 1, right);
  t.arenas.join('c', 1);
  assert.match(JSON.stringify(t.notice('c')), /sedang dipakai/);
  t.arenas.join('a', 2);
  assert.match(JSON.stringify(t.notice('a')), /sudah duduk/);
  t.add('a2', 'a', 3);
  t.arenas.join('a2', 3);
  assert.match(JSON.stringify(t.notice('a2')), /sudah duduk/, 'akun yang sama tidak bisa melawan diri sendiri');
  t.arenas.join('c', 4);
  assert.match(JSON.stringify(t.notice('c')), /Masuk dulu/, 'harus berada di dalam arena');
  // B menjawab setelah batas waktu (tick belum sempat jalan).
  t.say('b', true, 45_001);
  await t.pass(0);
  assert.deepEqual(t.view('b')!.reveal!.results.map((r) => [r.answered, r.correct]), [[true, false], [false, false]]);
});

test('keluar di tengah pertandingan: lawan menang hanya bila sudah punya jawaban benar', async () => {
  const early = setup();
  await early.begin();
  early.arenas.leave('b');
  await flush();
  assert.equal(early.view('b'), null);
  assert.equal(early.view('a')!.outcome!.kind, 'cancelled');
  assert.equal(early.view('a')!.outcome!.points, 0);
  assert.deepEqual([early.finished.length, early.cancelled], [0, ['m1']]);

  const later = setup();
  await later.begin();
  await later.round(true, true);
  later.say('a', true, 500); // jawaban ronde berjalan tetap dihitung
  later.arenas.leave('b');
  await flush();
  assert.equal(later.view('a')!.outcome!.points, 30);
  assert.deepEqual(later.finished[0]!.rows.map((r) => [r.result, r.points, r.correct]), [['win', 30, 2], ['forfeit', 0, 1]]);

  // Yang keluar tidak mendapat apa pun walau unggul.
  const leader = setup();
  await leader.begin();
  await leader.round(true, false);
  leader.arenas.leave('a');
  await flush();
  assert.equal(leader.view('b')!.outcome!.kind, 'cancelled');
  assert.equal(leader.finished.length, 0);
});

test('putus koneksi: bisa kembali dalam 20 detik; lewat itu dianggap keluar; dua-duanya hilang dibatalkan', async () => {
  const back = setup();
  await back.begin();
  back.arenas.disconnect('b');
  assert.equal(back.view('a')!.players[1]!.connected, false);
  await back.pass(19_000);
  back.add('b-baru', 'b');
  back.arenas.reattach('b', 'b-baru');
  assert.equal(back.view('b-baru')!.phase, 'question');
  assert.equal(back.view('b-baru')!.you, 1);
  assert.ok(back.seats.includes('b-baru:1:1'));
  assert.equal(back.view('a')!.players[1]!.connected, true);

  const gone = setup();
  await gone.begin();
  await gone.round(true, false);
  gone.arenas.disconnect('b');
  await gone.pass(20_000);
  assert.equal(gone.view('a')!.outcome!.kind, 'win');
  assert.equal(gone.view('a')!.outcome!.points, 30);

  const both = setup();
  await both.begin();
  await both.round(true, false);
  both.arenas.disconnect('a'); both.arenas.disconnect('b');
  await both.pass(20_000);
  assert.deepEqual([both.finished.length, both.cancelled, both.arenas.summary()[0]!.phase], [0, ['m1'], 'empty']);
});

test('menunggu lawan: kursi lepas saat keluar atau putus', async () => {
  const t = setup();
  t.add('a'); t.arenas.join('a', 1);
  assert.equal(t.view('a')!.phase, 'waiting');
  assert.deepEqual(t.arenas.summary()[0], { arena: 1, phase: 'waiting', names: ['A'] });
  t.arenas.leave('a');
  assert.equal(t.view('a'), null);
  t.arenas.join('a', 1);
  t.arenas.disconnect('a');
  assert.equal(t.arenas.summary()[0]!.phase, 'empty');
  assert.equal(t.started.length, 0);
});

test('gagal database: poin hanya diumumkan setelah tersimpan', async () => {
  const play = async (t: ReturnType<typeof setup>) => {
    await t.begin();
    for (let r = 0; r < ROUNDS; r++) await t.round(true, false);
    await sleep(40);
  };
  const retry = setup(); retry.fail.finish = 2;
  await play(retry);
  assert.equal(retry.view('a')!.outcome!.points, 30);

  const lost = setup(); lost.fail.lostReply = 1;
  await play(lost);
  assert.equal(lost.view('a')!.outcome!.saved, true, 'percobaan pertama sebenarnya tersimpan');
  assert.equal(lost.finished.length, 1);

  const down = setup(); down.fail.finish = 99;
  await play(down);
  assert.deepEqual([down.view('a')!.outcome!.kind, down.view('a')!.outcome!.points, down.view('a')!.outcome!.saved], ['cancelled', 0, false]);
  assert.deepEqual(down.cancelled, ['m1']);

  const noStart = setup(); noStart.fail.pick = 1;
  noStart.add('a'); noStart.add('b'); noStart.arenas.join('a', 1); noStart.arenas.join('b', 1);
  await flush();
  assert.equal(noStart.view('a'), null);
  assert.match(JSON.stringify(noStart.notice('a')), /gagal disiapkan/);
  assert.equal(noStart.arenas.summary()[0]!.phase, 'empty');
});

test('keluar saat soal sedang disiapkan: pertandingan yang terlanjur dibuat dibatalkan', async () => {
  const t = setup();
  t.add('a'); t.add('b'); t.arenas.join('a', 1); t.arenas.join('b', 1);
  assert.equal(t.view('a')!.phase, 'preparing');
  t.arenas.leave('b');
  await flush();
  assert.equal(t.view('a')!.phase, 'waiting');
  assert.ok(t.started.every((id) => t.cancelled.includes(id)));
});

test('kursi arena tidak bisa ditinggalkan lewat input, termasuk respawn', () => {
  const seated = sitAtArena(spawnSim(), 3, 1);
  assert.deepEqual([seated.x, seated.z, seated.y], [chair(3, 1).x, chair(3, 1).z, CHAIR_TOP]);
  const base: Command = { seq: 1, dt: 0.05, moveX: 1, moveY: 1, run: true, jump: true, yaw: 0 };
  for (const extra of [{}, { action: { type: 'respawn' } as const }, { action: { type: 'stand' } as const }, { action: { type: 'emote', id: 'wave' } as const }, { action: { type: 'sit', seat: null } as const }]) {
    const next = applyCommand(seated, { ...base, ...extra });
    assert.deepEqual(next.activity, { kind: 'arena', arena: 3, seat: 1 });
    assert.deepEqual([next.x, next.y, next.z], [seated.x, seated.y, seated.z]);
  }
});

test('validasi pesan arena: hanya masuk, keluar, dan teks jawaban', () => {
  const p = (v: unknown) => parseMessage(JSON.stringify(v));
  assert.deepEqual(p({ type: 'arenaJoin', arena: 15, points: 30 }), { type: 'arenaJoin', arena: 15 });
  assert.deepEqual(p({ type: 'arenaAnswer', matchId: 'm', round: 5, choice: 3, correct: true }), { type: 'arenaAnswer', matchId: 'm', round: 5, choice: 3 });
  for (const bad of [{ type: 'arenaJoin', arena: 16 }, { type: 'arenaJoin', arena: '1' }, { type: 'arenaJoin', arena: 1.5 }, { type: 'arenaAnswer', matchId: 'm', round: 6, choice: 0 },
    { type: 'arenaAnswer', matchId: 'm', round: 1, choice: 4 }, { type: 'arenaAnswer', matchId: 'm', round: 1, choice: -1 }, { type: 'arenaAnswer', matchId: 'm', round: 1, choice: '1' },
    { type: 'arenaAnswer', matchId: 'm', round: 1, text: 'jawaban' }, { type: 'arenaWin' }, { type: 'match' }]) assert.equal(p(bad), null);
});

test('dua client WebSocket: duduk, satu pertandingan penuh, sambung ulang di tengah, arena tanpa secret key', async () => {
  const ORIGIN = 'http://localhost:5173';
  const fake = createFakeArenaStore();
  let cleaned = 0;
  const service: ArenaService = { store: fake.store, async cancelOpenMatches() { cleaned++; return 0; }, async readiness() { return { ready: true, reason: '' }; } };
  const server = await startGameServer({
    backend: createFakeBackend().backend, port: 0, origins: [ORIGIN], tickMs: 10, log: () => {}, arena: service,
    arenaTimings: { countdownMs: 40, questionMs: 3000, revealMs: 40, resultMs: 150 },
  });
  const url = `ws://localhost:${server.port}`;
  // Posisi resmi dipindahkan langsung di server (perjalanan ke arena sudah diuji di dunia).
  const until = async (check: () => unknown, label: string) => {
    const end = Date.now() + 5000;
    while (!check()) { if (Date.now() > end) throw new Error(`timeout: ${label}`); await sleep(5); }
  };
  function client(token: string) {
    const inbox: ServerMessage[] = [], raw: string[] = [];
    let you = '', socket: WebSocket | undefined;
    const connection = createConnection({
      url, getToken: async () => token, delays: [30],
      createSocket: (u) => {
        socket = new WebSocket(u, { origin: ORIGIN });
        socket.on('message', (data) => raw.push(String(data)));
        return socket as unknown as globalThis.WebSocket;
      },
      onStatus: () => {},
      onMessage(m) { inbox.push(m); if (m.type === 'welcome') you = m.you; },
    });
    const last = <T extends ServerMessage['type']>(type: T) => inbox.filter((m) => m.type === type).at(-1) as Extract<ServerMessage, { type: T }> | undefined;
    return {
      inbox, raw, connection, last, id: () => you, match: () => last('match')?.match ?? null,
      send: (m: ClientMessage) => connection.send(m), drop: () => socket!.terminate(),
    };
  }
  const a = client('ali'), b = client('siti');
  try {
    await until(() => a.id() && b.id() && a.last('arenas')?.available && b.last('arenas')?.available, 'arena aktif');
    assert.equal(cleaned, 1);
    a.send({ type: 'arenaJoin', arena: 2 });
    await until(() => a.last('notice'), 'ditolak dari jauh');
    for (const c of [a, b]) Object.assign(server.world.simOf(c.id())!, { x: ARENAS[1]!.x, z: ARENAS[1]!.z - 3 });
    a.send({ type: 'arenaJoin', arena: 2 });
    await until(() => a.match()?.phase === 'waiting' && b.last('arenas')!.list[1]!.phase === 'waiting', 'menunggu');
    b.send({ type: 'arenaJoin', arena: 2 });
    await until(() => b.match()?.phase === 'question' && a.match()?.phase === 'question', 'soal pertama');
    // Keduanya terlihat duduk di kursi masing-masing, dan respawn tidak melepaskan.
    a.send({ type: 'input', commands: [{ seq: 1, dt: 0.05, moveX: 0, moveY: 1, run: true, jump: false, yaw: 0, action: { type: 'respawn' } }] });
    await until(() => b.last('state')?.players.find((p) => p.id === a.id())?.anim === 'sit', 'duduk');
    assert.equal(server.world.simOf(a.id())!.x, chair(2, 0).x);

    for (let round = 1; round <= ROUNDS; round++) {
      await until(() => a.match()?.phase === 'question' && a.match()!.round === round && b.match()?.round === round, `ronde ${round}`);
      const matchId = a.match()!.matchId, answer = ANSWERS[round - 1]!;
      // Selama ronde belum dibuka, tidak ada pesan yang membawa kunci jawaban atau nomor ayat.
      for (const text of [...a.raw, ...b.raw]) {
        const m = JSON.parse(text) as ServerMessage;
        if (m.type === 'match' && m.match && !m.match.reveal && m.match.phase !== 'result') assert.ok(!text.includes('"answer"') && !text.includes('"ayah"'), `bocor di ronde ${round}`);
      }
      if (round === 3) {
        const old = b.id();
        b.drop();
        await until(() => a.match()!.players[1]!.connected === false, 'lawan putus');
        await until(() => b.id() !== old && b.match()?.phase === 'question' && a.match()!.players[1]!.connected, 'kembali ke kursi');
        assert.equal(server.world.simOf(b.id())!.activity?.kind, 'arena');
      }
      const right = a.match()!.question!.options.indexOf(answer);
      assert.ok(right >= 0 && b.match()!.question!.options.length === 4);
      a.send({ type: 'arenaAnswer', matchId, round, choice: right });
      await sleep(20);
      b.send({ type: 'arenaAnswer', matchId, round, choice: round < 3 ? right : (right + 1) % 4 });
    }
    await until(() => a.match()?.phase === 'result' && b.match()?.phase === 'result', 'hasil');
    assert.deepEqual([a.match()!.outcome!.kind, a.match()!.outcome!.points, b.match()!.outcome!.kind, b.match()!.outcome!.points], ['win', 30, 'loss', 0]);
    assert.equal(fake.finished.length, 1);
    await until(() => a.match() === null && b.match() === null, 'arena dikosongkan');
    assert.equal(server.world.simOf(a.id())!.activity, null);
    assert.equal(server.world.simOf(a.id())!.y, 0);
  } finally {
    a.connection.close(); b.connection.close();
    await server.close();
  }

  const plain = await startGameServer({ backend: createFakeBackend().backend, port: 0, origins: [ORIGIN], log: () => {} });
  try {
    assert.equal(plain.arenas.status().available, false);
    assert.match(plain.arenas.status().reason, /secret key/);
  } finally { await plain.close(); }
});

test('akses database: header sesuai jenis key, pemetaan soal, dan alasan jujur bila belum siap', async () => {
  const calls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
  let reply: { status: number; body: unknown } = { status: 200, body: [] };
  const fetchFake = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as unknown as typeof fetch;
  const secretKey = 'sb_secret_uji_1234567890';
  const service = createArenaService({ url: 'https://x.supabase.co', secretKey, fetch: fetchFake });

  reply = { status: 200, body: [28, 29, 30].map((juz) => ({ juz, total: juz === 29 ? 4 : 50 })) };
  assert.match((await service.readiness()).reason, /juz 29 belum terisi/);
  reply = { status: 200, body: [28, 29, 30].map((juz) => ({ juz, total: 50 })) };
  assert.deepEqual(await service.readiness(), { ready: true, reason: '' });
  assert.equal(calls[0]!.url, 'https://x.supabase.co/rest/v1/rpc/arena_question_count');
  assert.equal(calls[0]!.headers.apikey, secretKey);
  assert.equal(calls[0]!.headers.authorization, undefined);
  reply = { status: 404, body: { message: 'not found' } };
  assert.match((await service.readiness()).reason, /Migration 005/);
  reply = { status: 401, body: { message: 'x' } };
  assert.match((await service.readiness()).reason, /ditolak/);
  reply = { status: 500, body: { message: 'rusak' } };
  await assert.rejects(service.readiness(), (e: Error) => !e.message.includes(secretKey));

  reply = { status: 200, body: fakeQuestions().map((q) => ({ id: q.id, juz: q.juz, surah: 1, surah_name: q.surahName, ayah: q.ayah, prompt: q.prompt, answer: q.answer, answer_plain: q.answerPlain, distractors: q.distractors })) };
  assert.deepEqual(await service.store.pickQuestions(['u1', 'u2'], 1), fakeQuestions());
  reply = { status: 200, body: fakeQuestions().map((q) => ({ ...q })) };
  await assert.rejects(service.store.pickQuestions(['u1', 'u2'], 1), /tidak lengkap/);
  reply = { status: 200, body: false };
  assert.equal(await service.store.finishMatch('m', 'u1', false, [{ userId: 'u1', correct: 1, timeMs: 5, juz: [30], result: 'win', points: 30 }]), false);
  assert.deepEqual(calls.at(-1)!.body, { p_match: 'm', p_winner: 'u1', p_is_draw: false, p_results: [{ user_id: 'u1', correct: 1, time_ms: 5, juz: [30], result: 'win', points: 30 }] });

  const jwt = `h.${Buffer.from('{"role":"service_role"}').toString('base64url')}.s`;
  await createArenaService({ url: 'https://x.supabase.co', secretKey: jwt, fetch: fetchFake }).store.cancelMatch('m');
  assert.equal(calls.at(-1)!.headers.authorization, `Bearer ${jwt}`);
});

test('secret key hanya dibaca dari sumber server dan tidak pernah ditampilkan', () => {
  const pub = { SUPABASE_URL: 'https://abcd.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_1234567890abcdef' };
  const secret = 'sb_secret_uji_1234567890';
  assert.equal(resolveConfig([pub, { SUPABASE_SECRET_KEY: secret }], [{}]).secretKey, '', 'berkas client diabaikan');
  assert.equal(resolveConfig([pub], [{}, { SUPABASE_SECRET_KEY: secret }]).secretKey, secret);
  const wrong = resolveConfig([pub], [{ SUPABASE_SECRET_KEY: pub.SUPABASE_PUBLISHABLE_KEY }]);
  assert.equal(wrong.secretKey, '');
  assert.ok(wrong.warnings.length === 1 && !wrong.warnings[0]!.includes('1234567890'));
  assert.throws(() => resolveConfig([pub, { VITE_SUPABASE_SECRET: secret }]), (e: Error) => !e.message.includes(secret));
});

test('level arena: 1-5 juz 30, 6-10 juz 30+29, 11-15 juz 30+29+28', async () => {
  const { arenaLevel, ARENAS } = await import('../../client/src/arena/layout.ts');
  assert.deepEqual([1, 5, 6, 10, 11, 15].map(arenaLevel), [1, 1, 2, 2, 3, 3]);
  assert.equal(ARENAS.length, 15);
  assert.equal(new Set(ARENAS.map((a) => `${a.x},${a.z}`)).size, 15, 'tidak ada arena bertumpuk');
});
