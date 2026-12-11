import assert from 'node:assert/strict';
import test from 'node:test';
import { flip, HIJAIYAH, memoryDone, newMemory, newOrder, newQuiz, orderNext, settle, RUKUN_ISLAM } from '../src/minigames/logic.ts';

test('huruf hijaiyah: 27 huruf unik dengan nama unik', () => {
  assert.equal(new Set(HIJAIYAH.map((h) => h.letter)).size, HIJAIYAH.length);
  assert.equal(new Set(HIJAIYAH.map((h) => h.name)).size, HIJAIYAH.length);
});
test('kartu pasangan: pasangan benar menetap, salah menutup lagi, selesai saat semua cocok', () => {
  let m = newMemory(4);
  const byPair = (p: number) => m.cards.filter((c) => c.pair === p).map((c) => c.id);
  const [a, b] = byPair(0) as [number, number], [c] = byPair(1) as [number];
  m = flip(m, a); m = flip(m, c);
  assert.ok(m.locked); assert.equal(flip(m, b), m, 'terkunci menolak kartu ketiga');
  m = settle(m); assert.ok(m.cards.every((x) => !x.open));
  m = flip(m, a); m = flip(m, b);
  assert.ok(m.cards[a]!.matched && m.cards[b]!.matched && m.moves === 2);
  for (let p = 1; p < 4; p++) { const [x, y] = byPair(p) as [number, number]; m = flip(flip(m, x), y); }
  assert.ok(memoryDone(m));
});
test('tebak huruf: satu jawaban benar di antara empat pilihan unik', () => {
  for (const q of newQuiz(10)) {
    assert.equal(q.options.length, 4); assert.equal(new Set(q.options).size, 4);
    assert.equal(HIJAIYAH.find((h) => h.letter === q.letter)!.name, q.options[q.answer]);
  }
});
test('urutan rukun: acakan tidak sama dengan urutan benar dan urutan benar diterima', () => {
  for (let i = 0; i < 20; i++) assert.notDeepEqual(newOrder('islam').shuffled, [...RUKUN_ISLAM]);
  const o = newOrder('iman');
  o.correct.forEach((v, i) => assert.ok(orderNext(o, i, v)));
  assert.equal(orderNext(o, 0, o.correct[1]!), false);
});
