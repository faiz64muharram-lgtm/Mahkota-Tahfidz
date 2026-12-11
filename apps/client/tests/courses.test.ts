import assert from 'node:assert/strict';
import test from 'node:test';
import { COLLIDERS, BOUNDS } from '../src/world/map.ts';
import { RUN_SPEED, JUMP_SPEED, GRAVITY, STEP_HEIGHT } from '../src/world/physics.ts';
import { advance, CHECKPOINTS, NPC, COURSES, courseById, newRun, platformBoxes, type Platform } from '../src/world/parkour.ts';

/** Waktu di udara sampai turun ke ketinggian `h` di atas titik lompat (detik). */
const airtime = (h: number) => (JUMP_SPEED + Math.sqrt(Math.max(0, JUMP_SPEED ** 2 - 2 * GRAVITY * h))) / GRAVITY;
const gap = (a: { x: number; z: number; hx: number; hz: number }, b: { x: number; z: number; hx: number; hz: number }) =>
  Math.hypot(Math.max(0, Math.abs(a.x - b.x) - a.hx - b.hx), Math.max(0, Math.abs(a.z - b.z) - a.hz - b.hz));

test('ada 5 lintasan dengan id unik dan 3 checkpoint masing-masing', () => {
  assert.equal(COURSES.length, 5);
  assert.equal(new Set(COURSES.map((c) => c.id)).size, 5);
  for (const c of COURSES) {
    assert.equal(c.checkpointPlatforms.length, CHECKPOINTS, c.id);
    assert.ok(c.checkpointPlatforms.every((i, k) => i < c.platforms.length - 1 && (k === 0 || i > c.checkpointPlatforms[k - 1]!)), c.id);
  }
});

test('setiap lompatan dapat dicapai dengan lari (tinggi ≤ 0,8 m dan jarak ≤ 70% jangkauan)', () => {
  for (const c of COURSES) {
    const first = c.platforms[0]!;
    assert.ok(first.top <= 0.8, `${c.id}: pijakan pertama terlalu tinggi`);
    const startBox = { x: c.start.x, z: c.start.z, hx: c.start.r, hz: c.start.r };
    assert.ok(gap(startBox, first) <= 1.0, `${c.id}: start terlalu jauh dari pijakan pertama (${gap(startBox, first)})`);
    c.platforms.forEach((p, i) => {
      if (i === 0) return;
      const prev = c.platforms[i - 1]!, up = p.top - prev.top;
      assert.ok(up <= 0.8 && up >= -0.01, `${c.id}[${i}] naik ${up}`);
      if (up <= STEP_HEIGHT) assert.ok(true);
      const reach = RUN_SPEED * airtime(Math.max(0, up));
      assert.ok(gap(prev, p) <= reach * 0.7, `${c.id}[${i}] celah ${gap(prev, p).toFixed(2)} > ${(reach * 0.7).toFixed(2)}`);
    });
  }
});

test('lintasan di dalam batas dunia dan tidak menimpa benda lain / lintasan lain', () => {
  const others = COLLIDERS.filter((c) => !(Math.abs(c.x - NPC.x) < 0.01 && Math.abs(c.z - NPC.z) < 0.01) && !platformBoxes().some((b) => b.x === c.x && b.z === c.z && (c as { top: number }).top === b.top));
  for (const c of COURSES) {
    for (const p of c.platforms) {
      assert.ok(p.x - p.hx > BOUNDS.minX && p.x + p.hx < BOUNDS.maxX && p.z - p.hz > BOUNDS.minZ && p.z + p.hz < BOUNDS.maxZ, `${c.id} keluar batas`);
      for (const o of others) {
        if (o.top <= p.top - 0.5) continue; // di bawah pijakan: tidak menghalangi
        const r = o.kind === 'circle' ? o.r : Math.max(o.hx, o.hz);
        const ox = o.kind === 'circle' ? o.r : o.hx, oz = o.kind === 'circle' ? o.r : o.hz;
        assert.ok(Math.abs(p.x - o.x) > p.hx + ox + 0.3 || Math.abs(p.z - o.z) > p.hz + oz + 0.3, `${c.id} menimpa benda di (${o.x},${o.z}) r=${r}`);
      }
    }
    const sb = { x: c.start.x, z: c.start.z, hx: c.start.r, hz: c.start.r };
    for (const o of others) {
      const ox = o.kind === 'circle' ? o.r : o.hx, oz = o.kind === 'circle' ? o.r : o.hz;
      assert.ok(Math.abs(sb.x - o.x) > sb.hx + ox || Math.abs(sb.z - o.z) > sb.hz + oz, `${c.id}: area start menimpa benda di (${o.x},${o.z})`);
    }
  }
  const all: (Platform & { id: string })[] = COURSES.flatMap((c) => c.platforms.map((p) => ({ ...p, id: c.id })));
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    if (a.id !== b.id) assert.ok(gap(a, b) > 0.5, `terlalu dekat ${a.id}/${b.id}`);
    else if (gap(a, b) === 0 && Math.abs(a.x - b.x) < a.hx + b.hx && Math.abs(a.z - b.z) < a.hz + b.hz) assert.ok(Math.abs(a.top - b.top) >= 0.5, `bertumpuk tanpa jarak tinggi ${a.id}`);
  }));
});

test('run mengikuti lintasan yang pertama dipijak; checkpoint dan finish sesuai lintasan itu', () => {
  for (const c of COURSES) {
    let run = newRun();
    const on = (p: Platform) => ({ x: p.x, y: p.top, z: p.z, grounded: true });
    run = advance(run, on(c.platforms[0]!), 0.1);
    assert.equal(run.status, 'running'); assert.equal(run.course, c.id);
    // Finish sebelum checkpoint tidak sah.
    assert.equal(advance(run, on(c.platforms[c.platforms.length - 1]!), 1).status, 'running');
    for (const i of c.checkpointPlatforms) run = advance(run, on(c.platforms[i]!), 1);
    assert.equal(run.cp, 3);
    run = advance(run, on(c.platforms[c.platforms.length - 1]!), 1);
    assert.equal(run.status, 'finished'); assert.equal(run.course, c.id);
  }
  assert.equal(courseById('tidak-ada'), undefined);
});
