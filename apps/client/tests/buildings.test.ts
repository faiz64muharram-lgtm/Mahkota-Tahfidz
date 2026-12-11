import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILDINGS, DORMS, CANTEEN_DOOR_DZ } from '../src/world/buildings.ts';
import { applyCommand, spawnSim, type Command, type Sim } from '../src/world/actions.ts';
import { step, type PlayerState } from '../src/world/physics.ts';
import { COLLIDERS, CEILINGS, POOL } from '../src/world/map.ts';
import { POOL_FLOOR, SLIDE, WATER_Y, canSlide, inWater } from '../src/world/pool.ts';
import { cameraFor, defaultOrbit } from '../src/world/camera.ts';

const base = (x: number, z: number, y = 0): PlayerState => ({ x, y, z, vy: 0, yaw: 0, grounded: true, speed: 0, distance: 0 });
/** Berjalan lurus ke arah (dx,dz) selama `seconds`. */
function walk(s: PlayerState, dx: number, dz: number, seconds: number, run = false): PlayerState {
  const yaw = Math.atan2(dx, dz);
  for (let i = 0; i < seconds * 30; i++) s = step(s, { moveX: 0, moveY: 1, run, jump: false }, yaw, 1 / 30);
  return s;
}

test('masjid: pemain bisa masuk lewat pintu utama dan berdiri di dalam', () => {
  const end = walk(base(0, 33, 0), 0, 1, 4);
  assert.ok(end.z > 37 && end.z < 47.5, `z=${end.z}`);
  assert.ok(Math.abs(end.y - 0.5) < 0.01, 'berdiri di lantai masjid');
});
test('masjid: dinding menahan pemain di luar pintu', () => {
  const end = walk(base(6, 33, 0), 0, 1, 4);
  assert.ok(end.z < 35.1, `z=${end.z}`);
});
test('asrama: tiap asrama bisa dimasuki lewat pintu di sisi menghadap tengah', () => {
  for (const d of DORMS) {
    const b = BUILDINGS.find((x) => x.id === d.id)!;
    const face = d.x > 0 ? -1 : 1;
    const end = walk(base(b.door.x + face * 1.5, b.door.z), -face, 0, 3);
    assert.ok(Math.abs(end.x - d.x) < 3.4, `${d.id}: x=${end.x}`);
    assert.ok(Math.abs(end.z - b.door.z) < 1.3, `${d.id}: z=${end.z}`);
  }
});
test('asrama: dinding luar menahan pemain', () => {
  const d = DORMS[0]!;
  const end = walk(base(d.x + 5, d.z + 3), -1, 0, 1.2); // dari sisi timur gedung timur (pintunya di barat)
  assert.ok(end.x > d.x + 3.4, `x=${end.x}`);
});
test('kantin: bisa dimasuki lewat pintu timur', () => {
  const end = walk(base(-42.5, -2 + CANTEEN_DOOR_DZ), -1, 0, 2.5);
  assert.ok(end.x < -44.3 && end.x > -47.8, `x=${end.x}`);
});
test('tidak ada penghalang tepat di titik pintu', () => {
  for (const b of BUILDINGS) {
    assert.ok(!COLLIDERS.some((c) => c.kind === 'box' && c.top > 1.2 && Math.abs(c.x - b.door.x) < c.hx && Math.abs(c.z - b.door.z) < c.hz), `${b.id}: pintu tertutup`);
  }
});
test('kamera dari dalam masjid berhenti di bawah langit-langit', () => {
  const orbit = { ...defaultOrbit(), pitch: 1.1, distance: 10 };
  const { eye } = cameraFor(orbit, { x: 0, y: 0.5, z: 41 });
  assert.ok(eye[1]! < 6.6, `kamera y=${eye[1]}`);
  assert.equal(CEILINGS.length, BUILDINGS.length);
});

const cmd = (over: Partial<Command> = {}): Command => ({ seq: 1, dt: 1 / 30, moveX: 0, moveY: 0, run: false, jump: false, yaw: 0, ...over });
function run(s: Sim, n: number, c: Partial<Command> = {}): Sim { for (let i = 0; i < n; i++) s = applyCommand(s, cmd(c)); return s; }

test('kolam: berjalan dari dek ke dalam air membuat pemain berenang (tenggelam sebahu, lebih lambat)', () => {
  let s = { ...spawnSim(), x: POOL.x, y: 0, z: POOL.z - POOL.hz - 1.2 };
  s = run(s, 90, { moveY: 1, yaw: 0 });
  assert.ok(inWater(s.x, s.y, s.z) || s.y <= WATER_Y, `y=${s.y}`);
  assert.ok(Math.abs(s.y - POOL_FLOOR) < 0.01, 'sampai di dasar kolam');
  const before = s.z; s = run(s, 30, { moveY: 1, yaw: 0 });
  assert.ok(s.z - before < 2.6 * 1 * 0.6 + 0.05, 'jarak 1 detik jalan di air lebih pendek');
});
test('kolam: tangga di sisi selatan membawa pemain keluar dari air', () => {
  let s = { ...spawnSim(), x: POOL.x + 6.5, y: POOL_FLOOR, z: POOL.z - 3 };
  s = run(s, 150, { moveY: 1, yaw: Math.PI });
  assert.ok(s.z < POOL.z - POOL.hz - 0.5 && s.y < 0.35, `z=${s.z} y=${s.y}`);
});
test('perosotan: tangga ke menara, aksi meluncur (server), mendarat di air', () => {
  let s: Sim = { ...spawnSim(), x: -47.5, y: 0, z: SLIDE.tower.z };
  s = run(s, 150, { moveY: 1, yaw: Math.PI / 2 });
  assert.ok(Math.abs(s.y - SLIDE.tower.top) < 0.01, `naik tangga: y=${s.y}`);
  assert.ok(canSlide(s), 'di atas menara dekat pintu luncur');
  assert.equal(canSlide({ x: -47.5, y: 0, z: SLIDE.tower.z }), false, 'dari bawah tidak bisa');
  s = applyCommand(s, cmd({ action: 'slide' }));
  assert.equal(s.activity?.kind, 'slide');
  let lastY = s.y, steps = 0;
  while (s.activity?.kind === 'slide' && steps++ < 400) {
    // Input pemain diabaikan selama meluncur (mencoba berbelok tidak mengubah jalur).
    s = applyCommand(s, cmd({ moveX: 1, moveY: 1, yaw: 2 }));
    assert.ok(s.y <= lastY + 1e-9, 'selalu turun'); assert.ok(Math.abs(s.x - SLIDE.start.x) < 1e-6); lastY = s.y;
  }
  assert.equal(s.activity, null);
  s = run(s, 60);
  assert.ok(Math.abs(s.y - POOL_FLOOR) < 0.01 && Math.abs(s.z - SLIDE.endZ) < 0.1, `mendarat di kolam: ${s.z},${s.y}`);
});
test('perosotan: aksi ditolak bila tidak berada di menara', () => {
  const s = applyCommand(spawnSim(), cmd({ action: 'slide' }));
  assert.equal(s.activity, null);
});

// ---- Lantai atas asrama
import { DORM_FLOOR_H, DORM_STAIR, dormStairs } from '../src/world/buildings.ts';
function goto(s: PlayerState, x: number, z: number, maxSeconds = 8): PlayerState {
  for (let i = 0; i < maxSeconds * 30; i++) {
    const dx = x - s.x, dz = z - s.z;
    if (Math.hypot(dx, dz) < 0.12) break;
    s = step(s, { moveX: 0, moveY: 1, run: false, jump: false }, Math.atan2(dx, dz), 1 / 30);
  }
  return s;
}
test('asrama: tangga membawa pemain ke lantai 2 (dan lantai 3 untuk asrama 3 lantai)', () => {
  for (const d of DORMS) {
    const { zE, ax, bx } = dormStairs(d);
    let s = goto(base(ax, zE - DORM_STAIR.run - 0.8), ax, zE - 0.25);
    assert.ok(Math.abs(s.y - DORM_FLOOR_H) < 0.01, `${d.id}: lantai 2 y=${s.y}`);
    if (d.floors < 3) continue;
    s = goto(s, (ax + bx) / 2, zE - 0.25); s = goto(s, bx, zE - 0.25); s = goto(s, bx, zE - DORM_STAIR.run + 0.25, 10);
    assert.ok(Math.abs(s.y - 2 * DORM_FLOOR_H) < 0.01, `${d.id}: lantai 3 y=${s.y}`);
    s = goto(s, d.x, d.z);
    assert.ok(Math.abs(s.y - 2 * DORM_FLOOR_H) < 0.01 && Math.abs(s.z - d.z) < 0.5, `${d.id}: berjalan di lantai 3 y=${s.y} z=${s.z}`);
  }
});
test('asrama: lantai atas menahan pemain, lantai dasar tetap bebas di bawahnya (lompat tidak mendorong keluar)', () => {
  for (const d of DORMS) {
    let s = goto(base(d.x, d.z - 1), d.x, d.z - 1); // lorong tengah lantai dasar (tidak ada perabot solid di tengah)
    for (let i = 0; i < 40; i++) s = step(s, { moveX: 0, moveY: 0, run: false, jump: i % 20 === 0 }, 0, 1 / 30);
    assert.ok(Math.hypot(s.x - d.x, s.z - (d.z - 1)) < 0.05 && s.y === 0, `${d.id}: bergeser ${s.x},${s.z},${s.y}`);
    // Dari lantai 2 di lantai papan, pemain berdiri di atasnya.
    const { zE, ax, bx } = dormStairs(d);
    let up = goto(base(ax, zE - DORM_STAIR.run - 0.8), ax, zE - 0.25);
    up = goto(up, (ax + bx) / 2, zE - 0.25); up = goto(up, (ax + bx) / 2, d.z - 1);
    assert.ok(Math.abs(up.y - DORM_FLOOR_H) < 0.01, `${d.id}: berdiri di lantai 2 y=${up.y}`);
  }
});
test('asrama: kamera di lantai atas tetap di dalam gedung dan di bawah langit-langit lantai itu', () => {
  const d = DORMS[0]!; // 3 lantai
  const orbit = { ...defaultOrbit(), pitch: 1.1, distance: 10 };
  const { eye } = cameraFor(orbit, { x: d.x, y: 2 * DORM_FLOOR_H, z: d.z });
  assert.ok(eye[1]! <= 3 * DORM_FLOOR_H - 0.1, `kamera y=${eye[1]}`);
  const out = cameraFor(orbit, { x: d.x + 8, y: 0, z: d.z });
  assert.ok(out.eye[1]! > 0, 'dari luar tidak error');
});
