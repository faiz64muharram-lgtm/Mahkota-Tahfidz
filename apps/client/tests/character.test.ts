import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ITEMS, SLOTS, defaultCustomization, equip, itemsFor, normalizeCustomization, sameCustomization, setColor,
  type Customization, type Slot,
} from '../src/character/catalog.ts';
import { buildCharacter, type Part } from '../src/character/buildCharacter.ts';
import type { CharacterGender } from '../src/database/types.ts';

/** Semua kombinasi pakaian yang sah untuk satu gender. */
function combos(gender: CharacterGender): Customization[] {
  return SLOTS[gender].reduce<Customization[]>((list, slot: Slot) => list.flatMap((c) => {
    const ids = itemsFor(gender, slot).map((i) => i.id);
    const options = equip(c, slot, null) !== c || !c.outfit[slot] ? [null, ...ids] : ids;
    return options.map((id) => equip(c, slot, id));
  }), [defaultCustomization(gender)]);
}
const ys = (p: Part) => p.mesh.positions.filter((_, i) => i % 3 === 1);
const bottom = (parts: Part[], name: string) => Math.min(...parts.filter((p) => p.name === name).flatMap(ys));

test('katalog client sama persis dengan seed database', () => {
  const read = (f: string) => readFileSync(new URL(`../../../supabase/migrations/${f}`, import.meta.url), 'utf8');
  const sql = read('20261128000004_seed_catalog.sql') + read('20261205000008_bundles_pets.sql');
  const rows = [...sql.matchAll(/\('(\w+)',\s*(?:'(\w+)'|null),\s*'(\w+)',/g)].map((m) => `${m[1]}|${m[2] ?? ''}|${m[3]}`);
  assert.deepEqual(ITEMS.map((i) => `${i.id}|${i.gender ?? ''}|${i.slot}`).sort(), rows.sort());
});

test('slot wajib tidak bisa dilepas dan item lintas gender ditolak', () => {
  const a = defaultCustomization('akhwat');
  assert.equal(equip(a, 'head', null), a);
  assert.equal(equip(a, 'dress', null), a);
  assert.equal(equip(a, 'head', 'peci'), a);
  const i = defaultCustomization('ikhwan');
  assert.equal(equip(i, 'bottom', null), i);
  assert.equal(equip(i, 'head', null).outfit.head, undefined);
  assert.equal(equip(i, 'head', null).colors.head, undefined);
});

test('warna, perbandingan, dan normalisasi data database', () => {
  const base = defaultCustomization('ikhwan');
  assert.equal(setColor(base, 'top', 'merah'), base);
  assert.equal(setColor(base, 'bag', '#112233'), base);
  const red = setColor(base, 'top', '#AA0000');
  assert.equal(red.colors.top, '#aa0000');
  assert.ok(!sameCustomization(base, red));
  assert.ok(sameCustomization(red, normalizeCustomization('ikhwan', red.outfit, { top: '#AA0000', bottom: red.colors.bottom, head: red.colors.head })));
  const repaired = normalizeCustomization('akhwat', { dress: 'sarung', head: 7 }, null);
  assert.deepEqual(repaired, defaultCustomization('akhwat'));
});

test('semua kombinasi menghasilkan mesh yang valid', () => {
  const all = [...combos('ikhwan'), ...combos('akhwat')];
  assert.equal(combos('ikhwan').length, 7 * 2 * 6 * 5 * 2);
  assert.equal(combos('akhwat').length, 6 * 6 * 5);
  for (const c of all) for (const part of buildCharacter(c)) {
    assert.ok(part.mesh.positions.every(Number.isFinite), `${part.name} NaN`);
    const count = part.mesh.positions.length / 3;
    assert.ok(part.mesh.indices.length > 0 && part.mesh.indices.every((i) => i >= 0 && i < count), part.name);
  }
});

test('semua outfit akhwat tertutup', () => {
  for (const c of combos('akhwat')) {
    const parts = buildCharacter(c);
    const skin = new Set(parts.filter((p) => p.surface === 'skin').map((p) => p.name));
    assert.deepEqual([...skin].sort(), ['face', 'hand', 'mouth', 'nose']); // tanpa leher, lengan, kaki
    assert.equal(parts.filter((p) => p.surface === 'hair').length, 0, 'tanpa rambut terlihat');
    assert.ok(bottom(parts, 'dress') <= 0.08, 'gamis sampai mata kaki');
    assert.ok(bottom(parts, 'sleeve') <= 0.83, 'lengan sampai pergelangan');
    assert.ok(bottom(parts, 'cape') < 1.0, 'penutup kepala menutup dada');
    assert.ok(parts.some((p) => p.name === 'hood'));
    // Wajah di luar tudung hanya boleh berada di area bukaan depan.
    const face = parts.find((p) => p.name === 'face')!.mesh.positions;
    for (let i = 0; i < face.length; i += 3) {
      const [x, y, z] = [face[i]!, face[i + 1]!, face[i + 2]!];
      const outside = (x / 0.15) ** 2 + ((y - 1.566) / 0.169) ** 2 + ((z + 0.004) / 0.151) ** 2 > 1;
      if (outside) assert.ok(z > 0 && Math.abs(x) < 0.1 && Math.abs(y - 1.554) < 0.116, `wajah tembus di ${x},${y},${z}`);
    }
  }
  const length = (head: string) => bottom(buildCharacter(equip(defaultCustomization('akhwat'), 'head', head)), 'cape');
  assert.ok(length('khimar') > length('hijab_panjang') && length('hijab_panjang') > length('jilbab_syari'));
});

test('ATURAN WAJIB: tidak ada mata pada kombinasi karakter mana pun', () => {
  const FORBIDDEN = /eye|iris|pupil|glint|brow|lash|lid|mata|alis|bulu|glasses|kacamata|visor/i;
  for (const c of [...combos('ikhwan'), ...combos('akhwat')]) for (const part of buildCharacter(c)) {
    assert.ok(!FORBIDDEN.test(part.name) && !FORBIDDEN.test(part.node), `bagian terlarang: ${part.name}`);
    // Geometri: di area mata hanya boleh ada permukaan kulit kepala itu sendiri, apa pun nama bagiannya.
    if (part.name === 'head' || part.name === 'face') continue;
    const p = part.mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
      // Dua zona elips di letak mata+alis, satu di antaranya (batang kacamata/visor).
      const zone = (cx: number, rx: number) => ((p[i]! - cx) / rx) ** 2 + ((p[i + 1]! - 1.592) / 0.024) ** 2 < 1;
      const inEyeArea = p[i + 2]! > 0.075 && (zone(-0.043, 0.028) || zone(0.043, 0.028) || zone(0, 0.015));
      assert.ok(!inEyeArea, `${part.name} berada di area mata`);
    }
  }
});

test('kepala ikhwan tidak menembus rambut', () => {
  const hair = buildCharacter(equip(defaultCustomization('ikhwan'), 'head', null)).find((p) => p.name === 'hair')!.mesh.positions;
  for (let i = 0; i < hair.length; i += 3) {
    const r = (hair[i]! / 0.125) ** 2 + ((hair[i + 1]! - 1.57) / 0.145) ** 2 + (hair[i + 2]! / 0.128) ** 2;
    assert.ok(r > 1, 'titik rambut berada di dalam kepala');
  }
});
