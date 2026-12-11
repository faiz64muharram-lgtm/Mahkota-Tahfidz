import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter } from '../src/character/buildCharacter.ts';
import { defaultCustomization } from '../src/character/catalog.ts';
import { pose } from '../src/character/pose.ts';
import { ARENA_HX, ARENA_HZ, ARENAS, arenaAt, standingSpot } from '../src/arena/layout.ts';
import { applyCommand, spawnSim } from '../src/world/actions.ts';
import { cameraFor, defaultOrbit, rotateOrbit, DISTANCE_MAX, DISTANCE_MIN, PITCH_MAX, PITCH_MIN } from '../src/world/camera.ts';
import { BOUNDS, COLLIDERS, POOL, SPAWN, zoneAt } from '../src/world/map.ts';
import { worldPieces } from '../src/world/models.ts';
import { RADIUS, RUN_SPEED, WALK_SPEED, spawnState, step, type Input, type PlayerState } from '../src/world/physics.ts';

const idle: Input = { moveX: 0, moveY: 0, run: false, jump: false };
const forward: Input = { ...idle, moveY: 1 };
function walk(from: PlayerState, input: Input, yaw: number, seconds: number, dt = 1 / 60): PlayerState {
  let s = from;
  for (let t = 0; t < seconds - 1e-9; t += dt) s = step(s, input, yaw, dt);
  return s;
}
const at = (x: number, z: number, y = 0): PlayerState => ({ ...spawnState(), x, z, y });

/** Apakah pusat pemain menembus benda yang tidak bisa dipijak dari ketinggiannya. */
function penetrating(s: PlayerState): boolean {
  return COLLIDERS.some((c) => {
    if (c.top <= s.y + 0.55) return false;
    if (c.kind === 'circle') return Math.hypot(s.x - c.x, s.z - c.z) < c.r + RADIUS - 0.02;
    return Math.hypot(Math.max(0, Math.abs(s.x - c.x) - c.hx), Math.max(0, Math.abs(s.z - c.z) - c.hz)) < RADIUS - 0.02;
  });
}

test('titik muncul bebas dari tabrakan dan diam bila tanpa input', () => {
  const s = walk(spawnState(), idle, 0, 2);
  assert.deepEqual([s.x, s.y, s.z], [SPAWN.x, 0, SPAWN.z]);
  assert.equal(penetrating(s), false);
});
test('maju, mundur, dan samping mengikuti arah kamera', () => {
  const a = walk(spawnState(), forward, 0, 1);
  assert.ok(Math.abs(a.z - SPAWN.z - WALK_SPEED) < 0.05 && Math.abs(a.x) < 1e-6);
  const right = walk(spawnState(), { ...idle, moveX: 1 }, 0, 1);
  assert.ok(right.x < -2, 'kanan layar saat menghadap +z adalah -x');
  const turned = walk(spawnState(), forward, Math.PI / 2, 1);
  assert.ok(turned.x > 2 && Math.abs(turned.z - SPAWN.z) < 0.01);
});
test('lari lebih cepat dan diagonal tidak lebih cepat dari lurus', () => {
  const run = walk(spawnState(), { ...forward, run: true }, 0, 1);
  assert.ok(Math.abs(run.speed - RUN_SPEED) < 0.01);
  const diagonal = walk(spawnState(), { ...forward, moveX: 1 }, 0, 1);
  assert.ok(Math.abs(diagonal.speed - WALK_SPEED) < 0.01);
});
test('melompat lalu mendarat; tidak bisa melompat lagi di udara', () => {
  let s = step(spawnState(), { ...idle, jump: true }, 0, 1 / 60);
  assert.equal(s.grounded, false);
  let peak = 0;
  for (let i = 0; i < 120; i++) { s = step(s, { ...idle, jump: i < 20 }, 0, 1 / 60); peak = Math.max(peak, s.y); if (s.grounded) break; }
  assert.ok(peak > 0.7 && peak < 1.1, String(peak));
  assert.deepEqual([s.y, s.grounded], [0, true]);
});
test('teras masjid bisa dinaiki, gedung masjid tidak bisa ditembus', () => {
  const s = walk(at(2, 22), { ...forward, run: true }, 0, 6);
  assert.ok(Math.abs(s.y - 0.5) < 1e-6, String(s.y));
  // Dinding depan masjid (z = 35); pintunya di x = 0, jadi dari x = 2 pemain tertahan di dinding.
  assert.ok(s.z <= 35 - RADIUS + 0.02 && s.z > 33, String(s.z));
});
test('turun dari teras jatuh kembali ke tanah', () => {
  const s = walk({ ...at(2, 33, 0.5) }, forward, Math.PI, 3);
  assert.deepEqual([s.y, s.grounded], [0, true]);
});
test('tidak menembus tembok walau frame sangat lambat', () => {
  const wall = walk(at(10, 2), { ...forward, run: true }, 0, 3, 0.25);
  assert.ok(wall.z < 6 - 0.3 - RADIUS + 0.02, String(wall.z));
});
test('gerbang bisa dilewati', () => {
  assert.ok(walk(at(0, 1), forward, 0, 4).z > 9);
  assert.ok(walk(at(0, -30), forward, Math.PI, 3).z < -36);
});
test('jalan acak panjang: tetap di dalam batas dan tidak pernah menembus benda', () => {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const start of [at(0, -2), at(-36, 5), at(33, 4), at(30, 35), at(-30, 38), at(8, 25)]) {
    let s = start, yaw = random() * 6;
    for (let i = 0; i < 2500; i++) {
      if (i % 90 === 0) yaw = random() * Math.PI * 2;
      s = step(s, { moveX: 0, moveY: 1, run: true, jump: random() < 0.03 }, yaw, 1 / 30);
      assert.ok(s.x >= BOUNDS.minX && s.x <= BOUNDS.maxX && s.z >= BOUNDS.minZ && s.z <= BOUNDS.maxZ);
      assert.ok(s.y >= -1.5 - 1e-6 && s.y < 5, `y=${s.y}`); // dasar kolam -1,5 m
      assert.equal(penetrating(s), false, `menembus di ${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)}`);
    }
  }
});
test('kamera: dibatasi, mendekat bila terhalang, tidak di bawah tanah', () => {
  const o = rotateOrbit(defaultOrbit(), 0, 99, 99);
  assert.deepEqual([o.pitch, o.distance], [PITCH_MAX, DISTANCE_MAX]);
  const low = rotateOrbit(defaultOrbit(), 0, -99, -99);
  assert.deepEqual([low.pitch, low.distance], [PITCH_MIN, DISTANCE_MIN]);
  const free = cameraFor(defaultOrbit(), { x: 0, y: 0, z: -14 });
  assert.ok(Math.abs(Math.hypot(...free.eye.map((v, i) => v - free.target[i]!)) - 5.5) < 1e-6);
  // Pemain tepat di depan asrama timur, kamera diarahkan ke dalam gedung.
  const near = cameraFor({ yaw: -Math.PI / 2, pitch: 0.2, distance: 6 }, { x: 16.5, y: 0, z: -14 });
  assert.ok(near.eye[0]! < 18.3, String(near.eye[0])); // dinding luar asrama di x = 18,4
  assert.ok(cameraFor(low, { x: 0, y: 0, z: -14 }).eye[1]! >= 0.35);
});
test('nama area', () => {
  assert.equal(zoneAt(SPAWN.x, SPAWN.z), 'Halaman Depan');
  assert.equal(zoneAt(0, 40), 'Masjid');
  assert.equal(zoneAt(-40, -2), 'Kantin');
  assert.equal(zoneAt(45, 4), 'Lapangan');
  assert.equal(zoneAt(58, 68), 'Kompleks Pesantren');
});
test('model dunia valid dan tidak memuat karakter', () => {
  for (const p of worldPieces()) {
    assert.ok(p.mesh.positions.every(Number.isFinite));
    assert.ok(p.mesh.indices.every((i) => i >= 0 && i < p.mesh.positions.length / 3));
  }
});
test('pose lari dan lompat valid; pakaian panjang melangkah lebih kecil', () => {
  for (const anim of ['run', 'jump'] as const) {
    for (const matrix of Object.values(pose(anim, 1.3, { distance: 2.2 }))) assert.ok([...matrix].every(Number.isFinite));
  }
  const tilt = (long: boolean) => Math.abs(pose('run', 0, { distance: Math.PI / 6.4, longGarment: long }).legL[6]!);
  assert.ok(tilt(true) < tilt(false) / 2);
  assert.ok(buildCharacter(defaultCustomization('akhwat')).length > 0);
});

test('arena: masuk hanya lewat gerbang, pagar tidak bisa dilompati, kursi punya tempat berdiri yang bebas', () => {
  const walk = (from: { x: number; z: number }, yaw: number, seconds: number, jump = false) => {
    let s = { ...spawnSim(), x: from.x, z: from.z };
    for (let i = 0; i < seconds * 30; i++) s = applyCommand(s, { seq: i, dt: 1 / 30, moveX: 0, moveY: 1, run: true, jump, yaw });
    return s;
  };
  for (const a of ARENAS) {
    assert.equal(arenaAt(walk({ x: a.x + 0.9, z: a.z - ARENA_HZ - 2 }, 0, 0.7).x, walk({ x: a.x + 0.9, z: a.z - ARENA_HZ - 2 }, 0, 0.7).z), a.id, `gerbang arena ${a.id}`);
    // Dari samping dan belakang, sambil terus melompat.
    for (const [from, yaw] of [[{ x: a.x - ARENA_HX - 2, z: a.z + 2 }, Math.PI / 2], [{ x: a.x + ARENA_HX + 2, z: a.z - 2 }, -Math.PI / 2], [{ x: a.x + 3.5, z: a.z - ARENA_HZ - 2 }, 0]] as const) {
      const s = walk(from, yaw, 2, true);
      assert.equal(arenaAt(s.x, s.z), null, `pagar arena ${a.id} tertembus dari ${from.x},${from.z}`);
    }
    for (const seat of [0, 1]) {
      const spot = standingSpot(a.id, seat);
      assert.equal(arenaAt(spot.x, spot.z), a.id);
      for (const c of COLLIDERS) {
        const inside = c.kind === 'circle' ? Math.hypot(spot.x - c.x, spot.z - c.z) < c.r + 0.3 : Math.abs(spot.x - c.x) < c.hx + 0.3 && Math.abs(spot.z - c.z) < c.hz + 0.3;
        assert.ok(!inside, `tempat berdiri arena ${a.id} kursi ${seat} tertimpa benda`);
      }
    }
  }
  assert.ok(ARENAS.every((a) => a.x - ARENA_HX > BOUNDS.minX && a.x + ARENA_HX < BOUNDS.maxX && a.z + ARENA_HZ < BOUNDS.maxZ));
});
