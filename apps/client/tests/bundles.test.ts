import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUNDLES, ITEMS, bundleItemIds, defaultCustomization, equip, findItem, isLocked, tierOf, type Customization } from '../src/character/catalog.ts';
import { buildCharacter } from '../src/character/buildCharacter.ts';
import { buildPet, isPetId, PET_IDS } from '../src/character/petModels.ts';
import { petFollow, PET_LEASH } from '../src/world/pets.ts';

test('bundle: tiga tingkat 100/200/300, tiap bundle punya 3 item per gender dan semuanya terkunci', () => {
  assert.deepEqual(BUNDLES.map((b) => b.points), [100, 200, 300]);
  for (const b of BUNDLES) for (const g of ['ikhwan', 'akhwat'] as const) {
    const ids = bundleItemIds(b, g);
    assert.equal(ids.length, 3);
    for (const id of ids) {
      const item = findItem(id)!;
      assert.equal(item.unlockPoints, b.points);
      assert.ok(item.gender === null || item.gender === g);
      assert.ok(isLocked(item, new Set()));
      assert.ok(!isLocked(item, new Set([id])));
    }
  }
  assert.ok(ITEMS.filter((i) => i.unlockPoints === undefined).every((i) => !tierOf(i.id)), 'item biasa bukan bundle');
});

test('bundle: tiap tingkat tampil berbeda dan makin mewah (lambang, selempang di 200+, pundak di 300)', () => {
  const names = (c: Customization) => new Set(buildCharacter(c).map((p) => p.name));
  const wear = (g: 'ikhwan' | 'akhwat', b: (typeof BUNDLES)[number]) => bundleItemIds(b, g).reduce((c, id) => equip(c, findItem(id)!.slot, id), defaultCustomization(g));
  for (const g of ['ikhwan', 'akhwat'] as const) {
    const [b1, b2, b3] = BUNDLES.map((b) => names(wear(g, b)));
    assert.ok(b1!.has('badge') && b2!.has('badge') && b3!.has('badge'));
    assert.ok(!b1!.has('sash') && b2!.has('sash') && b3!.has('sash'));
    assert.ok(!b2!.has('epaulette') && b3!.has('epaulette'));
    const accents = BUNDLES.map((b) => buildCharacter(wear(g, b)).find((p) => p.name === 'badge')!.color);
    assert.equal(new Set(accents).size, 3, 'warna aksen berbeda');
  }
});

test('bundle: tidak ada mata di pakaian bundle maupun di hewan', () => {
  for (const g of ['ikhwan', 'akhwat'] as const) for (const b of BUNDLES) {
    const c = bundleItemIds(b, g).reduce((x, id) => equip(x, findItem(id)!.slot, id), defaultCustomization(g));
    for (const p of buildCharacter(c)) assert.doesNotMatch(p.name, /eye|iris|pupil|lash|brow|lid|glass|visor|mask/i, p.name);
  }
  for (const id of PET_IDS) for (const p of buildPet(id)) assert.doesNotMatch(p.name, /eye|iris|pupil|lash|brow|lid/i, `${id}:${p.name}`);
});

test('pet: model valid untuk semua jenis; id tak dikenal ditolak', () => {
  for (const id of PET_IDS) {
    const parts = buildPet(id);
    assert.ok(parts.length >= 6, id);
    for (const p of parts) {
      assert.ok(p.mesh.positions.every(Number.isFinite), `${id}:${p.name}`);
      const n = p.mesh.positions.length / 3;
      assert.ok(p.mesh.indices.length > 0 && p.mesh.indices.every((i) => i >= 0 && i < n));
    }
  }
  assert.ok(isPetId('kucing') && !isPetId('naga') && !isPetId(null) && !isPetId({}));
});

test('pet: mengikuti pemilik, menyusul bila tertinggal jauh, tidak meloncat tiap frame', () => {
  let s = petFollow(undefined, { x: 0, z: 0, yaw: 0 }, 0.016, 0);
  const start = { x: s.x, z: s.z };
  // Pemilik berlari lurus 20 m ke +z: pet mengejar tanpa pernah melesat lebih dari ~speed*dt per frame.
  let owner = 0, maxStep = 0;
  for (let i = 0; i < 600; i++) {
    owner += 5.4 / 60;
    const next = petFollow(s, { x: 0, z: owner, yaw: 0 }, 1 / 60, i / 60);
    maxStep = Math.max(maxStep, Math.hypot(next.x - s.x, next.z - s.z));
    s = next;
  }
  assert.ok(Math.hypot(s.x - 0.75, s.z - (owner - 0.85)) < 0.6, 'pet dekat tujuannya');
  assert.ok(maxStep < 0.25, `langkah per frame wajar (${maxStep.toFixed(3)})`);
  assert.ok(start.x !== 0);
  const far = petFollow(s, { x: 100, z: 100, yaw: 0 }, 0.016, 0);
  assert.ok(Math.hypot(far.x - 100, far.z - 100) < PET_LEASH, 'teleport pemilik: pet langsung ikut');
});
