import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, checkpointSpot, CHECKPOINT_PLATFORMS, CHECKPOINTS, FINISH, newRun, NPC, PLATFORMS, START, type Run } from '../src/world/parkour.ts';
import { step, spawnState, type PlayerState } from '../src/world/physics.ts';
import { applyCommand, spawnSim } from '../src/world/actions.ts';
import { COLLIDERS } from '../src/world/map.ts';

/** Pemain "robot": lari ke arah target lalu lompat di tepi. Dipakai untuk membuktikan jalurnya bisa dilalui. */
function hop(from: PlayerState, to: { x: number; z: number; hx: number; hz: number; top: number }, leave: { x: number; z: number; r: number }): PlayerState {
  let s = from;
  for (let i = 0; i < 240; i++) {
    const dx = to.x - s.x, dz = to.z - s.z, yaw = Math.atan2(dx, dz);
    // Lompat di tepi pijakan asal, seperti pemain sungguhan (sisakan 0,25 m).
    const atEdge = Math.hypot(s.x - leave.x, s.z - leave.z) >= leave.r - 0.25;
    s = step(s, { moveX: 0, moveY: 1, run: true, jump: s.grounded && atEdge }, yaw, 1 / 60);
    if (s.grounded && Math.abs(s.y - to.top) < 0.01 && Math.abs(s.x - to.x) <= to.hx && Math.abs(s.z - to.z) <= to.hz) return s;
  }
  return s;
}

test('jalur parkour: setiap pijakan bisa dicapai dengan lari dan lompat dari pijakan sebelumnya', () => {
  let s: PlayerState = { ...spawnState(), x: START.x - 1, z: START.z, y: 0 };
  PLATFORMS.forEach((p, i) => {
    // Mulai dari tengah pijakan sebelumnya (atau pijakan awal) supaya tiap lompatan diuji sendiri.
    const prev = i === 0 ? { x: START.x, z: START.z, top: 0 } : PLATFORMS[i - 1]!;
    s = { ...spawnState(), x: prev.x, z: prev.z, y: prev.top };
    const end = hop(s, p, { x: prev.x, z: prev.z, r: 'hx' in prev ? prev.hx : 1.9 });
    assert.ok(end.grounded && Math.abs(end.y - p.top) < 0.01 && Math.abs(end.x - p.x) <= p.hx && Math.abs(end.z - p.z) <= p.hz, `pijakan ${i} tidak tercapai (y=${end.y.toFixed(2)})`);
  });
});

test('jalur parkour: tidak bisa dilewati dengan jalan kaki biasa (harus ada lompatan)', () => {
  assert.ok(PLATFORMS[1]!.top - PLATFORMS[0]!.top > 0.55, 'selisih tinggi melebihi tinggi anak tangga otomatis');
});

test('checkpoint dan finish: berurutan, finish hanya setelah semua checkpoint', () => {
  const at = (i: number) => ({ x: PLATFORMS[i]!.x, y: PLATFORMS[i]!.top, z: PLATFORMS[i]!.z, grounded: true });
  let r: Run = newRun();
  r = advance(r, at(0), 0.1); assert.equal(r.status, 'running');
  // Langsung ke finish tanpa checkpoint: tidak sah.
  r = advance(r, at(PLATFORMS.length - 1), 0.1); assert.equal(r.status, 'running'); assert.equal(r.cp, 0);
  // Checkpoint 2 sebelum 1: tidak dihitung.
  r = advance(r, at(CHECKPOINT_PLATFORMS[1]!), 0.1); assert.equal(r.cp, 0);
  CHECKPOINT_PLATFORMS.forEach((pi, i) => { r = advance(r, at(pi), 0.5); assert.equal(r.cp, i + 1); });
  assert.equal(r.status, 'running');
  r = advance(r, at(PLATFORMS.length - 1), 0.5); assert.equal(r.status, 'finished');
  const seconds = r.seconds;
  r = advance(r, at(0), 5); assert.equal(r.seconds, seconds, 'waktu berhenti setelah finish');
  // Melayang di atas pijakan tidak dihitung.
  assert.equal(advance({ status: 'running', cp: 0, seconds: 0 }, { ...at(CHECKPOINT_PLATFORMS[0]!), grounded: false }, 0.1).cp, 0);
});

test('mengulang: kembali ke awal atau respawn menghapus kemajuan', () => {
  const run: Run = { status: 'running', cp: 0, seconds: 7 };
  assert.deepEqual(advance(run, { x: START.x, y: 0, z: START.z, grounded: true }, 0.1), newRun());
  assert.deepEqual(advance({ status: 'running', cp: 2, seconds: 30 }, { x: 0, y: 0, z: 0, grounded: true }, 0.1, true), newRun());
  assert.equal(advance(newRun(), { x: 0, y: 0, z: -2, grounded: true }, 1).status, 'idle', 'berjalan di tempat lain tidak memulai waktu');
});

test('aksi checkpoint: dibatasi ke checkpoint yang sudah dicapai server', () => {
  const sim = { ...spawnSim(), x: 5, z: 5 };
  const cmd = { seq: 1, dt: 0.016, moveX: 0, moveY: 0, run: false, jump: false, yaw: 0, action: 'checkpoint' as const, cp: CHECKPOINTS };
  const locked = applyCommand(sim, cmd, new Set(), 0);
  assert.deepEqual([locked.x, locked.z], [START.x, START.z], 'belum mencapai apa pun: hanya titik awal');
  const two = applyCommand(sim, { ...cmd, cp: 2 }, new Set(), 2);
  const spot = checkpointSpot(2);
  assert.deepEqual([two.x, two.y, two.z], [spot.x, spot.y, spot.z]);
  const cheat = applyCommand(sim, { ...cmd, cp: 3 }, new Set(), 1);
  assert.deepEqual([cheat.x, cheat.z], [checkpointSpot(1).x, checkpointSpot(1).z], 'meminta checkpoint yang belum dicapai ditolak');
});

test('NPC berdiri di finish dan menghalangi jalan; tidak ada benda lain di titik awal', () => {
  assert.ok(Math.abs(NPC.x - FINISH.x) <= FINISH.hx && Math.abs(NPC.z - FINISH.z) <= FINISH.hz);
  assert.equal(NPC.y, FINISH.top);
  assert.ok(COLLIDERS.some((c) => c.kind === 'box' && c.x === NPC.x && c.z === NPC.z));
  assert.ok(!COLLIDERS.some((c) => c.kind === 'box' && Math.abs(c.x - START.x) < 1 && Math.abs(c.z - START.z) < 1 && c.top > 0));
});
