import assert from 'node:assert/strict';
import test from 'node:test';
import { FLY_MAX_Y, isAdminRole, isCheating, NO_ADMIN, parseMode, type AdminMode } from '../src/world/adminMode.ts';
import { spawnState, step, type PlayerState } from '../src/world/physics.ts';
import { createPredictor } from '../src/net/sync.ts';
import { spawnSim } from '../src/world/actions.ts';

const run = (mode: AdminMode, secs = 1, input = { moveX: 0, moveY: 1, run: true, jump: false } as Parameters<typeof step>[1]) => {
  let s: PlayerState = spawnState();
  for (let i = 0; i < secs * 60; i++) s = step(s, input, 0, 1 / 60, mode);
  return s;
};

test('role admin hanya dari role database, bukan nama', () => {
  assert.ok(isAdminRole('admin') && isAdminRole('super_admin'));
  assert.equal(isAdminRole('player'), false);
  assert.equal(isAdminRole('admin_faiz'), false);
});
test('parseMode menolak nilai di luar daftar', () => {
  assert.deepEqual(parseMode({ speed: 3, fly: true, noclip: false, hidden: true }), { speed: 3, fly: true, noclip: false, hidden: true });
  for (const bad of [null, 5, { speed: 99, fly: false, noclip: false, hidden: false }, { speed: 2, fly: 'ya', noclip: false, hidden: false }, { speed: 2 }]) assert.equal(parseMode(bad), null);
  assert.equal(isCheating(NO_ADMIN), false);
});
test('lari ×5 menempuh jarak jauh lebih besar dari biasa', () => {
  const a = run(NO_ADMIN), b = run({ ...NO_ADMIN, speed: 5 });
  assert.ok(Math.hypot(b.x - 0, b.z - 0) > 0);
  const d = (s: PlayerState) => Math.hypot(s.x - spawnState().x, s.z - spawnState().z);
  assert.ok(d(b) > d(a) * 3, `${d(a)} vs ${d(b)}`);
});
test('terbang: naik, tertahan batas tinggi; tanpa mode terbang input fly diabaikan', () => {
  const up = run({ ...NO_ADMIN, fly: true }, 3, { moveX: 0, moveY: 0, run: false, jump: false, fly: 1 });
  assert.ok(up.y > 5 && up.y <= FLY_MAX_Y, String(up.y));
  const no = run(NO_ADMIN, 1, { moveX: 0, moveY: 0, run: false, jump: false, fly: 1 });
  assert.ok(no.y < 0.1, String(no.y));
});
test('predictor memakai mode admin', () => {
  const p = createPredictor(spawnSim());
  p.setMode({ ...NO_ADMIN, fly: true });
  for (let i = 0; i < 120; i++) p.apply({ seq: i + 1, dt: 1 / 60, moveX: 0, moveY: 0, run: false, jump: false, fly: 1, yaw: 0 }, false);
  assert.ok(p.sim.y > 3, String(p.sim.y));
});
