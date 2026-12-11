import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultCustomization } from '../../client/src/character/catalog.ts';
import { censor, cleanText } from '../../client/src/net/chatFilter.ts';
import type { ServerMessage } from '../../client/src/net/protocol.ts';
import { applyCommand, nearestSeat, SEATS, spawnSim, type Command } from '../../client/src/world/actions.ts';
import { RUN_SPEED, WALK_SPEED } from '../../client/src/world/physics.ts';
import { parseDotenv, resolveConfig } from '../src/config.ts';
import { parseMessage } from '../src/validate.ts';
import { createWorld, type Account } from '../src/world.ts';
import { CHECKPOINT_PLATFORMS, PLATFORMS, START } from '../../client/src/world/parkour.ts';

const cmd = (seq: number, extra: Partial<Command> = {}): Command => ({ seq, dt: 1 / 60, moveX: 0, moveY: 0, run: false, jump: false, yaw: 0, ...extra });
const account = (name: string, extra: Partial<Account> = {}): Account =>
  ({ userId: `uid-${name}`, username: name, look: defaultCustomization('ikhwan'), blocked: [], muted: false, role: 'player', ...extra });

function setup() {
  let time = 1_000_000, n = 0;
  const world = createWorld({ now: () => time, newId: () => `s${++n}` });
  const join = (name: string, extra: Partial<Account> = {}) => {
    const inbox: ServerMessage[] = [];
    const id = world.join(account(name, extra), (m) => inbox.push(structuredClone(m)));
    return { id, inbox, of: <T extends ServerMessage['type']>(type: T) => inbox.filter((m) => m.type === type) as Extract<ServerMessage, { type: T }>[] };
  };
  return { world, join, wait: (ms: number) => { time += ms; } };
}

test('join: pemain saling terlihat, tanpa membocorkan ID akun', () => {
  const { world, join } = setup();
  const a = join('ali'), b = join('siti');
  assert.equal(b.of('welcome')[0]!.players[0]!.name, 'ali');
  assert.equal(a.of('join')[0]!.player.name, 'siti');
  world.broadcast();
  for (const message of [...a.inbox, ...b.inbox]) assert.ok(!JSON.stringify(message).includes('uid-'), message.type);
  assert.equal(a.of('state')[0]!.players.length, 1);
});
test('server menghitung gerak sendiri dan membatasi speed hack', () => {
  const { world, join, wait } = setup();
  const a = join('ali');
  const start = world.simOf(a.id)!.z;
  // Client curang: 600 perintah (10 detik gerak) dikirim dalam sekejap.
  for (let i = 0; i < 20; i++) world.input(a.id, Array.from({ length: 30 }, (_, k) => cmd(i * 30 + k + 1, { moveY: 1, run: true })));
  const moved = world.simOf(a.id)!.z - start;
  assert.ok(moved <= RUN_SPEED * 0.5 + 0.05, String(moved));
  // dt raksasa juga tidak menambah jatah.
  wait(1000);
  const before = world.simOf(a.id)!.z;
  world.input(a.id, [cmd(1000, { moveY: 1, dt: 999 }), cmd(1001, { moveY: 1, dt: 999 })]);
  assert.ok(world.simOf(a.id)!.z - before <= WALK_SPEED * 0.5 + 0.05);
});
test('kecepatan normal tidak dipotong; perintah ulangan diabaikan', () => {
  const { world, join, wait } = setup();
  const a = join('ali');
  const start = world.simOf(a.id)!.z;
  let seq = 0;
  for (let t = 0; t < 30; t++) { wait(66); world.input(a.id, Array.from({ length: 4 }, () => cmd(++seq, { moveY: 1, dt: 0.0165 }))); }
  assert.ok(Math.abs(world.simOf(a.id)!.z - start - WALK_SPEED * 30 * 4 * 0.0165) < 0.1);
  const z = world.simOf(a.id)!.z;
  wait(500);
  world.input(a.id, [cmd(seq, { moveY: 1 }), cmd(3, { moveY: 1 })]);
  assert.equal(world.simOf(a.id)!.z, z);
});
test('emote tersiar, berhenti sendiri, dan batal bila bergerak', () => {
  let s = applyCommand(spawnSim(), cmd(1, { action: 'wave' }));
  assert.deepEqual(s.activity?.kind === 'emote' && s.activity.id, 'wave');
  for (let i = 0; i < 200; i++) s = applyCommand(s, cmd(i + 2));
  assert.equal(s.activity, null);
  s = applyCommand(applyCommand(spawnSim(), cmd(1, { action: 'salam' })), cmd(2, { moveY: 1 }));
  assert.equal(s.activity, null);
  const air = applyCommand(spawnSim(), cmd(1, { jump: true }));
  assert.equal(applyCommand(air, cmd(2, { action: 'wave' })).activity, null, 'tidak bisa emote di udara');
});
test('duduk di lantai dan di bangku; kursi terisi tidak bisa dipakai; berdiri turun ke depan bangku', () => {
  const floor = applyCommand(spawnSim(), cmd(1, { action: 'sit' }));
  assert.deepEqual(floor.activity, { kind: 'sit', seat: null });
  assert.equal(applyCommand(floor, cmd(2, { action: 'stand' })).activity, null);
  const near = { ...spawnSim(), x: SEATS[0]!.x, z: SEATS[0]!.z - 1 };
  const seated = applyCommand(near, cmd(1, { action: 'bench' }));
  assert.deepEqual([seated.activity, seated.y, seated.z], [{ kind: 'sit', seat: 0 }, 0.48, SEATS[0]!.z]);
  const other = applyCommand(near, cmd(1, { action: 'bench' }), new Set([0]));
  assert.ok(other.activity === null || (other.activity.kind === 'sit' && other.activity.seat !== 0));
  const up = applyCommand(seated, cmd(2, { moveY: 1 }));
  assert.ok(up.activity === null && up.y === 0 && up.z < SEATS[0]!.z - 0.5);
  assert.equal(applyCommand(spawnSim(), cmd(1, { action: 'bench' })).activity, null, 'jauh dari bangku');
});
test('dua pemain tidak bisa menduduki kursi yang sama di server', () => {
  const { world, join, wait } = setup();
  const a = join('ali'), b = join('siti');
  for (const p of [a, b]) Object.assign(world.simOf(p.id)!, { x: SEATS[0]!.x, z: SEATS[0]!.z - 1 });
  wait(1000);
  world.input(a.id, [cmd(1, { action: 'bench' })]);
  world.input(b.id, [cmd(1, { action: 'bench' })]);
  const seat = (id: string) => { const x = world.simOf(id)!.activity; return x?.kind === 'sit' ? x.seat : null; };
  assert.equal(seat(a.id), 0);
  assert.notEqual(seat(b.id), 0);
});
test('keluar diberitahukan; sambung ulang cepat melanjutkan posisi', () => {
  const { world, join, wait } = setup();
  const a = join('ali'), b = join('siti');
  wait(1000);
  world.input(a.id, [cmd(1, { moveY: 1, dt: 0.25 }), cmd(2, { moveY: 1, dt: 0.25 })]);
  const z = world.simOf(a.id)!.z;
  world.leave(a.id);
  assert.equal(b.of('leave')[0]!.id, a.id);
  wait(5000);
  assert.equal(world.simOf(join('ali').id)!.z, z);
  world.leave(world.memberIdFor('uid-ali')!);
  wait(61_000);
  assert.equal(world.simOf(join('ali').id)!.z, spawnSim().z);
});
test('chat: disiarkan, disensor, dibatasi lajunya', () => {
  const { world, join, wait } = setup();
  const a = join('ali'), b = join('siti');
  world.chat(a.id, '  Assalamu’alaikum‮\n semua  ');
  assert.equal(b.of('chat')[0]!.text, 'Assalamu’alaikum semua');
  world.chat(a.id, 'terlalu cepat');
  assert.equal(b.of('chat').length, 1);
  assert.match(a.of('notice')[0]!.text, /cepat/);
  for (let i = 0; i < 10; i++) { wait(700); world.chat(a.id, `pesan ${i}`); }
  assert.equal(b.of('chat').length, 5, 'maksimal 5 per 10 detik');
  wait(11_000);
  world.chat(a.id, 'dasar goblok');
  assert.equal(b.of('chat').at(-1)!.text, 'dasar ***');
  wait(700); world.chat(a.id, 'dasar goblok');
  assert.equal(b.of('chat').length, 6, 'pesan kembar ditolak');
  wait(700); world.chat(a.id, '   ');
  assert.equal(b.of('chat').length, 6);
});
test('chat: dibisukan moderator dan blokir dua arah', () => {
  const { world, join, wait } = setup();
  const muted = join('bisu', { muted: true }), a = join('ali'), b = join('siti', { blocked: ['uid-ali'] });
  world.chat(muted.id, 'halo');
  assert.equal(a.of('chat').length, 0);
  world.chat(a.id, 'halo');
  wait(700); world.chat(b.id, 'hai');
  assert.deepEqual(a.of('chat').map((m) => m.text), ['halo']);
  assert.deepEqual(b.of('chat').map((m) => m.text), ['hai']);
  assert.equal(b.of('welcome')[0]!.players.find((p) => p.name === 'ali')!.blocked, true);
  world.setBlocked(b.id, a.id, false);
  wait(700); world.chat(a.id, 'sudah bisa?');
  assert.equal(b.of('chat').at(-1)!.text, 'sudah bisa?');
});
test('filter kata: variasi umum tertangkap, kata biasa tidak', () => {
  for (const bad of ['anjing', 'ANJIIING!', '4nj1ng', 'a n j i n g', 'b.a.n.g.s.a.t', 'goblokmu']) assert.ok(censor(bad).includes('***'), bad);
  for (const fine of ['asuransi', 'tahu tempe', 'saya mau ke masjid', 'a b c d', 'dia pintar', 'as salam', 'bagus!']) assert.equal(censor(fine), fine);
  assert.equal(cleanText('x'.repeat(500), 200).length, 200);
});
test('pesan client divalidasi ketat', () => {
  const ok = { type: 'input', commands: [cmd(1, { moveY: 9 })] };
  const parsed = parseMessage(JSON.stringify(ok));
  assert.equal(parsed?.type === 'input' && parsed.commands[0]!.moveY, 1);
  const bad: unknown[] = [
    null, [], 'teks', { type: 'teleport', x: 1 }, { type: 'input', commands: [] },
    { type: 'input', commands: Array.from({ length: 31 }, () => cmd(1)) },
    { type: 'input', commands: [{ ...cmd(1), dt: -1 }] }, { type: 'input', commands: [{ ...cmd(1), yaw: 'x' }] },
    { type: 'input', commands: [{ ...cmd(1), seq: 1.5 }] }, { type: 'input', commands: [{ ...cmd(1), action: 'fly' }] },
    { type: 'chat', text: 'x'.repeat(2000) }, { type: 'hello', protocol: 1, token: '' },
    { type: 'report', id: 's1', reason: 'bukan', details: '', token: 't' }, { type: 'block', id: 's1', blocked: 'ya', token: 't' },
  ];
  for (const value of bad) assert.equal(parseMessage(JSON.stringify(value)), null, JSON.stringify(value)?.slice(0, 80));
  assert.equal(parseMessage('{rusak'), null);
  // Posisi yang diselipkan client dibuang.
  const extra = parseMessage(JSON.stringify({ type: 'input', commands: [{ ...cmd(1), x: 999, y: 999 }] }));
  assert.ok(extra?.type === 'input' && !('x' in extra.commands[0]!));
});
test('konfigurasi: pinjam .env.local client; secret key ditolak', () => {
  const local = parseDotenv('# k\nVITE_SUPABASE_URL="https://abc.supabase.co"\r\nVITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_x # publik\n');
  const config = resolveConfig([{}, local]);
  assert.deepEqual([config.url, config.key, config.port], ['https://abc.supabase.co', 'sb_publishable_x', 2567]);
  assert.deepEqual(config.origins, ['http://localhost:5173', 'http://127.0.0.1:5173']);
  assert.throws(() => resolveConfig([{ SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' }, local]), /SECRET/);
  assert.throws(() => resolveConfig([{}]), /belum ada/);
});

test('parkour: checkpoint dan finish dihitung server berurutan; hasil dikirim sekali', () => {
  let time = 1_000_000, n = 0;
  const finished: { userId: string; seconds: number }[] = [];
  const checkpoints: string[] = [];
  const world = createWorld({ now: () => time, newId: () => `p${++n}`, onFinish: (userId, _id, run) => finished.push({ userId, seconds: run.seconds }), onCheckpoint: (userId) => checkpoints.push(userId) });
  const inbox: ServerMessage[] = [];
  const id = world.join(account('ali'), (m) => inbox.push(structuredClone(m)));
  let seq = 0;
  const stand = (platform: number) => {
    const p = PLATFORMS[platform]!, sim = world.simOf(id)!;
    Object.assign(sim, { x: p.x, y: p.top, z: p.z, vy: 0, grounded: true, activity: null });
    time += 400;
    world.input(id, [cmd(++seq, { dt: 0.4 })]);
  };
  // Melompati langsung ke finish tidak sah.
  stand(0); stand(PLATFORMS.length - 1);
  assert.equal(finished.length, 0);
  // Meminta checkpoint yang belum dicapai: hanya sampai titik awal.
  world.input(id, [cmd(++seq, { action: 'checkpoint', cp: 3, dt: 0.01 })]);
  assert.deepEqual([world.simOf(id)!.x, world.simOf(id)!.z], [START.x, START.z]);
  stand(0);
  for (const pi of CHECKPOINT_PLATFORMS) stand(pi);
  stand(PLATFORMS.length - 1);
  assert.equal(checkpoints.length, 3, 'tiap checkpoint dicatat sekali untuk quest');
  assert.equal(finished.length, 1);
  assert.equal(finished[0]!.userId, 'uid-ali');
  assert.ok(finished[0]!.seconds > 0.5, String(finished[0]!.seconds));
  stand(PLATFORMS.length - 1);
  assert.equal(finished.length, 1, 'tidak dikirim berulang');
  // Setelah mencapai checkpoint 2 lalu mengulang, teleport hanya sampai yang pernah dicapai server.
  world.input(id, [cmd(++seq, { action: 'respawn', dt: 0.01 })]);
  world.input(id, [cmd(++seq, { action: 'checkpoint', cp: 2, dt: 0.01 })]);
  assert.deepEqual([world.simOf(id)!.x, world.simOf(id)!.z], [START.x, START.z], 'respawn menghapus kemajuan');
});

test('validasi: aksi checkpoint hanya dengan nomor bulat yang wajar', () => {
  const base = { type: 'input', commands: [{ seq: 1, dt: 0.016, moveX: 0, moveY: 0, run: false, jump: false, yaw: 0, action: 'checkpoint', cp: 2 }] };
  assert.ok(parseMessage(JSON.stringify(base)));
  for (const bad of [-1, 1.5, 'x', 1000]) assert.equal(parseMessage(JSON.stringify({ ...base, commands: [{ ...base.commands[0], cp: bad }] })), null);
});

test('rekor parkour: dikirim ke fungsi database dengan secret key di header apikey, bukan dari client', async () => {
  const { createArenaService } = await import('../src/arenaStore.ts');
  const calls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
  const service = createArenaService({
    url: 'https://x.supabase.co', secretKey: 'sb_secret_test',
    fetch: (async (url: string, init: { headers: Record<string, string>; body: string }) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ best_ms: 41000, improved: true }), { status: 200 });
    }) as unknown as typeof fetch,
  });
  const result = await service.recordParkour!('uid-1', 'utama', 41.04);
  assert.deepEqual(result, { bestSeconds: 41, improved: true });
  assert.equal(calls[0]!.url, 'https://x.supabase.co/rest/v1/rpc/parkour_record');
  assert.deepEqual(calls[0]!.body, { p_user: 'uid-1', p_course: 'utama', p_ms: 41040 });
  assert.equal(calls[0]!.headers.apikey, 'sb_secret_test');
  assert.equal(calls[0]!.headers.authorization, undefined);
});

test('quest: peristiwa dikirim ke fungsi database oleh server, jumlah 1, dengan secret key', async () => {
  const { createArenaService } = await import('../src/arenaStore.ts');
  const bodies: unknown[] = [];
  const service = createArenaService({
    url: 'https://x.supabase.co', secretKey: 'sb_secret_test',
    fetch: (async (url: string, init: { body: string }) => { assert.ok(url.endsWith('/rpc/quest_event')); bodies.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }) as unknown as typeof fetch,
  });
  await service.questEvent!('uid-1', 'arena_won');
  assert.deepEqual(bodies, [{ p_user: 'uid-1', p_event: 'arena_won', p_amount: 1 }]);
});

test('admin: mode cheat hanya untuk role admin dari database; pemain biasa ditolak', () => {
  const { world, join } = setup();
  const player = join('ali'), admin = join('bos', { role: 'admin' });
  assert.equal(admin.of('welcome')[0]!.admin, true);
  assert.equal(player.of('welcome')[0]!.admin, false);
  const mode = { speed: 5, fly: true, noclip: true, hidden: false };
  world.admin(player.id, { kind: 'mode', mode });
  assert.match(player.of('notice').at(-1)!.text, /hanya untuk admin/);
  assert.equal(player.of('adminMode').length, 0);
  assert.equal(world.cheating(player.id), false);
  // Menamai diri "admin" tidak memberi hak apa pun.
  const faker = join('admin', { role: 'player' });
  world.admin(faker.id, { kind: 'kick', id: player.id });
  assert.match(faker.of('notice').at(-1)!.text, /hanya untuk admin/);
  world.admin(admin.id, { kind: 'mode', mode });
  assert.equal(admin.of('adminMode').at(-1)!.mode.speed, 5);
  assert.equal(world.cheating(admin.id), true);
});
test('admin: lari cepat, terbang, dan tembus dinding dihitung server', () => {
  const { world, join, wait } = setup();
  const admin = join('bos', { role: 'super_admin' }), plain = join('ali');
  const seqs = new Map<string, number>();
  const run = (id: string, n: number, extra: Partial<Command>) => { for (let i = 0; i < n; i++) { const q = (seqs.get(id) ?? 0) + 1; seqs.set(id, q); world.input(id, [cmd(q, { dt: 0.05, ...extra })]); wait(50); } };
  world.admin(admin.id, { kind: 'mode', mode: { speed: 3, fly: false, noclip: false, hidden: false } });
  const z0 = world.simOf(admin.id)!.z, z1 = world.simOf(plain.id)!.z;
  run(admin.id, 20, { moveY: 1 }); run(plain.id, 20, { moveY: 1 });
  assert.ok(world.simOf(admin.id)!.z - z0 > (world.simOf(plain.id)!.z - z1) * 2.5, 'admin ×3 jauh lebih cepat');
  world.admin(admin.id, { kind: 'mode', mode: { speed: 1, fly: true, noclip: false, hidden: false } });
  run(admin.id, 20, { fly: 1 });
  assert.ok(world.simOf(admin.id)!.y > 5, `terbang: y=${world.simOf(admin.id)!.y}`);
});
test('admin: spectator tak terlihat pemain lain dan tak bisa masuk arena atau mencatat parkour', () => {
  const { world, join } = setup();
  const admin = join('bos', { role: 'admin' }), a = join('ali');
  world.admin(admin.id, { kind: 'mode', mode: { speed: 1, fly: true, noclip: true, hidden: true } });
  assert.equal(a.of('leave').at(-1)!.id, admin.id, 'pemain lain menerima leave');
  world.broadcast();
  assert.equal(a.of('state').at(-1)!.players.length, 0, 'tak ada di state pemain lain');
  assert.equal(admin.of('state').at(-1)!.players.length, 1, 'admin tetap melihat pemain');
  assert.equal(world.cheating(admin.id), true);
  const late = join('budi');
  assert.equal(late.of('welcome')[0]!.players.some((p) => p.id === admin.id), false, 'pendatang baru juga tidak melihatnya');
  world.admin(admin.id, { kind: 'mode', mode: { speed: 1, fly: false, noclip: false, hidden: false } });
  assert.equal(a.of('join').at(-1)!.player.name, 'bos');
  assert.equal(world.cheating(admin.id), false);
});
test('admin: teleport, ikuti pemain, kick (bukan sesama admin), pengumuman', () => {
  const { world, join } = setup();
  const admin = join('bos', { role: 'admin' }), other = join('rival', { role: 'super_admin' }), a = join('ali');
  world.admin(admin.id, { kind: 'teleport', x: -40, z: 55, y: 3 });
  assert.equal(world.simOf(admin.id)!.z, 55);
  world.admin(admin.id, { kind: 'teleport', x: 99999, z: -99999, y: 0 });
  assert.ok(Math.abs(world.simOf(admin.id)!.x) < 400, 'dibatasi batas dunia');
  world.admin(admin.id, { kind: 'teleportTo', id: a.id });
  assert.ok(Math.abs(world.simOf(admin.id)!.x - (world.simOf(a.id)!.x + 1.2)) < 1e-9);
  assert.equal(world.admin(admin.id, { kind: 'kick', id: other.id }).kick, undefined);
  assert.equal(world.admin(admin.id, { kind: 'kick', id: a.id }).kick, a.id);
  assert.equal(world.admin(a.id, { kind: 'kick', id: admin.id }).kick, undefined, 'pemain biasa tak bisa kick');
  world.admin(admin.id, { kind: 'announce', text: 'Lomba hafalan jam 4' });
  assert.match(a.of('notice').at(-1)!.text, /Pengumuman admin: Lomba hafalan jam 4/);
});
test('admin: validasi pesan (mode asing, teleport liar, pengumuman kosong ditolak)', () => {
  const ok = parseMessage(JSON.stringify({ type: 'admin', action: { kind: 'mode', mode: { speed: 5, fly: true, noclip: false, hidden: true } } }));
  assert.equal(ok?.type, 'admin');
  for (const bad of [
    { kind: 'mode', mode: { speed: 99, fly: true, noclip: false, hidden: false } },
    { kind: 'mode', mode: { speed: 2, fly: 'ya', noclip: false, hidden: false } },
    { kind: 'teleport', x: 1e9, z: 0, y: 0 }, { kind: 'teleport', x: 0, z: 0, y: 5000 },
    { kind: 'announce', text: '   ' }, { kind: 'role', role: 'super_admin' }, { kind: 'kick' },
  ]) assert.equal(parseMessage(JSON.stringify({ type: 'admin', action: bad })), null, JSON.stringify(bad));
});

import { SECRET_FLOOR, SECRET_ITEMS } from '../../client/src/world/secret.ts';
test('relik ruang rahasia: klaim hanya sah di dekat relik di ruang bawah, dan boost dihitung server', () => {
  const { world, join, wait } = setup();
  const a = join('ali');
  const relic = SECRET_ITEMS[0]!;
  assert.equal(world.canClaim(a.id, relic.id), 'far');
  // Di dekat relik tetapi di darat/kolam: tetap ditolak.
  const sim = world.simOf(a.id)!;
  Object.assign(sim, { x: relic.x + 0.4, z: relic.z, y: -1.5 });
  assert.equal(world.canClaim(a.id, relic.id), 'far');
  Object.assign(sim, { y: SECRET_FLOOR });
  assert.equal(world.canClaim(a.id, relic.id), 'ok');
  assert.equal(world.canClaim(a.id, SECRET_ITEMS[1]!.id), 'far');
  world.setItems(a.id, [relic.id]);
  assert.equal(world.canClaim(a.id, relic.id), 'owned');
  assert.deepEqual(a.of('secret').at(-1), { type: 'secret', items: [relic.id], boost: 1.1 });
  // Boost: lari lebih jauh 10% dibanding tanpa relik.
  const b = join('siti');
  const run = (id: string) => { const z0 = world.simOf(id)!.z; for (let i = 0; i < 20; i++) { world.input(id, [cmd(i + 1, { moveY: 1, run: true, dt: 0.05 })]); wait(50); } return world.simOf(id)!.z - z0; };
  Object.assign(world.simOf(b.id)!, { x: 0, z: -2, y: 0 }); Object.assign(world.simOf(a.id)!, { x: 10, z: -2, y: 0 });
  const slow = run(b.id), fast = run(a.id);
  assert.ok(fast > slow * 1.05 && fast < slow * 1.15, `${fast} vs ${slow}`);
});
test('relik dari database dibawa saat masuk (welcome) dan relik tak dikenal diabaikan', () => {
  const { join } = setup();
  const a = join('ali', { secretItems: ['jimat_kilat', 'palsu'] });
  assert.deepEqual(a.of('welcome')[0]!.secret, ['jimat_kilat']);
});
test('pesan claimSecret: hanya id relik yang dikenal diterima', () => {
  assert.deepEqual(parseMessage(JSON.stringify({ type: 'claimSecret', item: 'sepatu_angin' })), { type: 'claimSecret', item: 'sepatu_angin' });
  assert.equal(parseMessage(JSON.stringify({ type: 'claimSecret', item: 'x' })), null);
});
