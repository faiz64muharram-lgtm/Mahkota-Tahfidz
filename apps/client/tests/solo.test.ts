import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidUsername, USERNAME_PATTERN } from '../src/database/username.ts';
import { ARENA_LEVELS, arenaLevel, arenaTitle, ARENAS } from '../src/arena/layout.ts';
import { toUserMessage } from '../src/database/errors.ts';

test('nama bebas: tanpa awalan santri_, spasi/titik/strip boleh di tengah', () => {
  for (const ok of ['Ahmad Fauzi', 'Siti.Aisyah', 'umar-99', 'Zaid_01', 'abc', 'A1b2C3d4E5f6G7h8I9j0']) assert.ok(isValidUsername(ok), ok);
  for (const bad of ['ab', ' Ahmad', 'Ahmad ', '_abc', 'abc_', 'Ahmad  Fauzi', 'a'.repeat(21), '', 'nama<script>']) assert.equal(isValidUsername(bad), false, bad);
  assert.ok(new RegExp(`^${USERNAME_PATTERN}$`).test('Nama Bebas'));
});
test('arena 1-5 juz 30, 6-10 juz 30+29, 11-15 juz 30+29+28', () => {
  assert.equal(ARENAS.length, 15);
  assert.deepEqual(ARENA_LEVELS.map((l) => l.juz), [[30], [30, 29], [30, 29, 28]]);
  assert.equal(arenaTitle(1), 'Arena 1 · Juz 30');
  assert.equal(arenaTitle(7), 'Arena 7 · Juz 30 + 29');
  assert.equal(arenaTitle(15), 'Arena 15 · Juz 30 + 29 + 28');
  assert.deepEqual([4, 5, 6, 11].map(arenaLevel), [1, 1, 2, 3]);
});
test('pesan error solo dalam bahasa Indonesia', () => {
  assert.match(toUserMessage({ message: 'juz_invalid' }), /juz/i);
  assert.match(toUserMessage({ message: 'solo_rate' }), /Terlalu banyak/);
});
