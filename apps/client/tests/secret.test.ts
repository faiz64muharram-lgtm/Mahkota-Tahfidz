import assert from 'node:assert/strict';
import test from 'node:test';
import { step, type PlayerState } from '../src/world/physics.ts';
import { POOL_FLOOR } from '../src/world/pool.ts';
import { boostFor, effectiveMode, inSecretRoom, nearestRelic, SECRET_FLOOR, SECRET_HOLE, SECRET_ITEMS, SECRET_ROOM } from '../src/world/secret.ts';
import { NO_ADMIN } from '../src/world/adminMode.ts';

const at = (x: number, y: number, z: number): PlayerState => ({ x, y, z, vy: 0, yaw: 0, grounded: true, speed: 0, distance: 0 });
function goto(s: PlayerState, x: number, z: number, seconds = 8): PlayerState {
  for (let i = 0; i < seconds * 30; i++) {
    const dx = x - s.x, dz = z - s.z;
    if (Math.hypot(dx, dz) < 0.1) break;
    s = step(s, { moveX: 0, moveY: 1, run: false, jump: false }, Math.atan2(dx, dz), 1 / 30);
  }
  return s;
}
const hcz = (SECRET_HOLE.z0 + SECRET_HOLE.z1) / 2;

test('dari kolam, berjalan lewat tangga di dasar kolam sampai ke ruang rahasia', () => {
  let s = at(-33, POOL_FLOOR, hcz);
  s = goto(s, SECRET_HOLE.x1 + 0.2, hcz);
  s = goto(s, SECRET_HOLE.x0 - 0.8, hcz, 10);
  assert.ok(Math.abs(s.y - SECRET_FLOOR) < 0.01, `y=${s.y}`);
  assert.ok(inSecretRoom(s));
  s = goto(s, -45.5, 45);
  assert.ok(Math.abs(s.y - SECRET_FLOOR) < 0.01 && Math.abs(s.x + 45.5) < 0.3, `jalan di ruangan x=${s.x} y=${s.y}`);
});
test('keluar lagi lewat tangga; dasar kolam di atas ruangan tetap padat', () => {
  let s = at(-45, SECRET_FLOOR, hcz);
  s = goto(s, SECRET_HOLE.x0 - 0.3, hcz); s = goto(s, SECRET_HOLE.x1 + 1.5, hcz, 10);
  assert.ok(Math.abs(s.y - POOL_FLOOR) < 0.01, `y=${s.y}`);
  // Berjalan di dasar kolam tepat di atas ruangan: tidak jatuh.
  let top = at(-43, POOL_FLOOR, 47.5);
  for (let i = 0; i < 60; i++) top = step(top, { moveX: 0, moveY: 0, run: false, jump: false }, 0, 1 / 30);
  assert.equal(top.y, POOL_FLOOR);
  top = goto(top, -42, 42);
  assert.ok(Math.abs(top.y - POOL_FLOOR) < 0.01, 'tetap di dasar kolam');
});
test('lubang hanya bisa dimasuki dari tangga (sisi lain terhalang dinding lubang)', () => {
  for (const [sx, sz] of [[(SECRET_HOLE.x0 + SECRET_HOLE.x1) / 2, SECRET_HOLE.z0 - 1.5], [(SECRET_HOLE.x0 + SECRET_HOLE.x1) / 2, SECRET_HOLE.z1 + 1.5], [SECRET_HOLE.x0 - 1.5, hcz]] as const) {
    const s = goto(at(sx, POOL_FLOOR, sz), (SECRET_HOLE.x0 + SECRET_HOLE.x1) / 2, hcz, 4);
    assert.ok(s.y >= POOL_FLOOR - 0.01, `masuk dari sisi terlarang: y=${s.y}`);
  }
});
test('pemain di ruang bawah tidak bisa keluar lewat dinding atau lompat tembus langit-langit', () => {
  let s = at(-45.5, SECRET_FLOOR, 45);
  for (const [x, z] of [[-60, 45], [-30, 48], [-45, 30], [-45, 60]] as const) { s = goto(s, x, z, 6); assert.ok(inSecretRoom(s), `keluar ruangan ke (${x},${z}): ${s.x},${s.z},${s.y}`); }
  for (let i = 0; i < 60; i++) s = step(s, { moveX: 0, moveY: 0, run: false, jump: i % 25 === 0 }, 0, 1 / 30);
  assert.ok(s.y < -3.5);
  assert.ok(SECRET_ROOM.x0 < s.x && s.x < SECRET_ROOM.x1);
});
test('relik: terdekat hanya terdeteksi di ruang bawah; boost 10% per relik dan tidak berlaku saat parkour', () => {
  const r = SECRET_ITEMS[1]!;
  assert.equal(nearestRelic({ x: r.x + 0.5, y: SECRET_FLOOR, z: r.z })?.id, r.id);
  assert.equal(nearestRelic({ x: r.x + 0.5, y: POOL_FLOOR, z: r.z }), null, 'dari kolam di atasnya tidak bisa');
  assert.equal(nearestRelic({ x: -38, y: SECRET_FLOOR, z: 42 }), null);
  assert.equal(boostFor(0), 1); assert.ok(Math.abs(boostFor(3) - 1.3) < 1e-9); assert.ok(Math.abs(boostFor(99) - 1.3) < 1e-9);
  assert.equal(effectiveMode(NO_ADMIN, 1.2, false).speed, 1.2);
  assert.equal(effectiveMode(NO_ADMIN, 1.2, true).speed, 1);
  assert.equal(effectiveMode({ ...NO_ADMIN, speed: 2 }, 1.2, false).speed, 2.4);
});

import { animationOf } from '../src/world/animation.ts';
import { inWater, WATER_Y } from '../src/world/pool.ts';
test('ruang rahasia kering (tidak melambat, tidak berenang); kolam tetap berenang', () => {
  assert.equal(inWater(-45, SECRET_FLOOR, 45), false);
  assert.equal(inWater(-45, POOL_FLOOR, 45), true);
  const base = { x: -45, y: POOL_FLOOR, z: 40, vy: 0, yaw: 0, grounded: true, distance: 0 };
  assert.equal(animationOf({ ...base, speed: 2 }), 'swim');
  assert.equal(animationOf({ ...base, speed: 0 }), 'tread');
  assert.equal(animationOf({ ...base, y: SECRET_FLOOR, speed: 4 }), 'run');
  assert.equal(animationOf({ ...base, x: 0, z: 0, y: 0, speed: 4 }), 'run');
  assert.ok(WATER_Y < 0);
  // Kecepatan di ruang rahasia sama dengan di darat (tidak terkena WATER_SPEED).
  let s = at(-45.5, SECRET_FLOOR, 43), s0 = s;
  for (let i = 0; i < 15; i++) s = step(s, { moveX: 0, moveY: 1, run: true, jump: false }, 0, 1 / 30);
  assert.ok(Math.hypot(s.x - s0.x, s.z - s0.z) > 0.5 * 5.4 * 0.9, 'berlari normal di ruang rahasia (setengah detik)');
});
