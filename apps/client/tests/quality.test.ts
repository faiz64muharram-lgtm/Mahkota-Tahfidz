import assert from 'node:assert/strict';
import test from 'node:test';
import { createQuality, QUALITY_SCALES } from '../src/world/quality.ts';

const feed = (q: ReturnType<typeof createQuality>, ms: number, n: number) => { let last: number | null = null; for (let i = 0; i < n; i++) { const r = q.sample(ms); if (r !== null) last = r; } return last; };

test('kualitas turun bertahap saat tersendat dan berhenti di skala terendah', () => {
  const q = createQuality(0);
  assert.equal(feed(q, 40, 45), QUALITY_SCALES[1]);
  feed(q, 40, 45 * 5);
  assert.equal(q.scale(), QUALITY_SCALES[QUALITY_SCALES.length - 1]);
});
test('kualitas naik lagi hanya setelah lancar cukup lama', () => {
  const q = createQuality(2);
  assert.equal(feed(q, 10, 45 * 3), null, 'belum cukup lama');
  assert.equal(feed(q, 10, 45), QUALITY_SCALES[1]);
});
test('frame loncatan besar (tab tertidur) tidak dihitung', () => {
  const q = createQuality(0);
  assert.equal(feed(q, 900, 200), null);
  assert.equal(q.level(), 0);
});
