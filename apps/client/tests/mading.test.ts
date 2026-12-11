import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filledSlots, MADING_SLOTS, nextFilled, parseMading, photoUrl } from '../src/world/mading.ts';

test('mading: selalu 10 slot; kosong/rusak/tidak aman = belum diisi', () => {
  assert.equal(parseMading(null).length, MADING_SLOTS);
  assert.ok(parseMading(undefined).every((s) => s.file === null));
  const slots = parseMading({ photos: [
    { file: 'promo.jpg', title: 'Promo', caption: 'Diskon' }, { file: '' }, { file: '../rahasia.png' }, { file: 'https://x.com/a.jpg' },
    { file: 'a/b.jpg' }, { file: 'script.js' }, { file: 5 }, null, { file: 'ok (2).webp', title: 7 },
  ] });
  assert.deepEqual(filledSlots(slots), [0, 8]);
  assert.equal(slots[0]!.title, 'Promo');
  assert.equal(slots[8]!.title, '');
  assert.equal(parseMading({ photos: Array.from({ length: 30 }, () => ({ file: 'a.jpg' })) }).length, 10, 'lebih dari 10 diabaikan');
});

test('mading: navigasi hanya melewati slot terisi dan melingkar', () => {
  const slots = parseMading({ photos: [{ file: 'a.jpg' }, {}, {}, { file: 'b.png' }, {}, {}, {}, {}, {}, { file: 'c.gif' }] });
  assert.equal(nextFilled(slots, 0, 1), 3);
  assert.equal(nextFilled(slots, 9, 1), 0);
  assert.equal(nextFilled(slots, 0, -1), 9);
  assert.equal(nextFilled(parseMading(null), 0, 1), null);
  assert.equal(photoUrl('a b.jpg'), '/assets/mading/a%20b.jpg');
});

test('berkas mading.json bawaan valid: 10 slot, semuanya belum diisi', () => {
  const json = JSON.parse(readFileSync(new URL('../public/assets/mading/mading.json', import.meta.url), 'utf8'));
  assert.equal(json.photos.length, 10);
  assert.ok(parseMading(json).every((s) => s.file === null));
});
