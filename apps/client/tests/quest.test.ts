import assert from 'node:assert/strict';
import test from 'node:test';
import { wibDay } from '../src/ui/questPanel.ts';

test('hari quest berganti tepat 00.00 WIB (17.00 UTC)', () => {
  assert.equal(wibDay(Date.UTC(2026, 11, 9, 16, 59, 59)), '2026-12-09');
  assert.equal(wibDay(Date.UTC(2026, 11, 9, 17, 0, 0)), '2026-12-10');
  assert.equal(wibDay(Date.UTC(2026, 11, 9, 23, 0, 0)), '2026-12-10');
});
