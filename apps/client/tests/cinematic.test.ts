import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEPART, DURATION, LINES, SCENES, CUTS, sample, type Who } from '../src/cinematic/timeline.ts';
import { buildCast } from '../src/cinematic/cast.ts';
import { defaultCustomization, equip } from '../src/character/catalog.ts';
import { buildCharacter } from '../src/character/buildCharacter.ts';
import { pose, type Anim } from '../src/character/pose.ts';

const WHO: Who[] = ['ayah', 'ibu', 'santri'];
const times = Array.from({ length: Math.round(DURATION * 20) + 1 }, (_, i) => i / 20);

test('santri memakai persis pilihan pemain; orang tua dibuat pembuat karakter yang sama', () => {
  for (const player of [equip(defaultCustomization('ikhwan'), 'bottom', 'sarung'), equip(defaultCustomization('akhwat'), 'dress', 'abaya')]) {
    const cast = buildCast(player);
    assert.deepEqual(cast.santri.look, player);
    assert.deepEqual(cast.santri.parts, buildCharacter(player));
    assert.equal(cast.ayah.look.gender, 'ikhwan');
    assert.equal(cast.ibu.look.gender, 'akhwat');
    for (const who of WHO) assert.deepEqual(cast[who].parts, buildCharacter(cast[who].look));
  }
});

test('tidak ada mata pada seluruh tokoh cinematic', () => {
  const cast = buildCast(defaultCustomization('akhwat'));
  for (const who of WHO) assert.ok(cast[who].parts.every((p) => !/eye|iris|pupil|brow|lash|lid/i.test(p.name)), who);
});

test('empat scene berurutan dan semua nilai valid', () => {
  assert.deepEqual([...new Set(times.map((t) => sample(t).scene))], [1, 2, 3, 4]);
  assert.deepEqual(SCENES.map((s) => s.id), [1, 2, 3, 4]);
  for (const t of times) {
    const f = sample(t);
    const numbers = [...f.camera.eye, ...f.camera.target, f.camera.fov, f.car.x, f.car.z, f.car.heading,
      ...WHO.flatMap((w) => [f.actors[w].x, f.actors[w].y, f.actors[w].z, f.actors[w].yaw, f.actors[w].amount])];
    assert.ok(numbers.every(Number.isFinite), `t=${t}`);
    assert.ok(f.camera.eye[1]! > 0.5, `kamera di bawah tanah t=${t}`);
  }
});

test('tidak ada teleport: mobil, tokoh yang berdiri, dan kamera bergerak mulus', () => {
  for (let i = 1; i < times.length; i++) {
    const a = sample(times[i - 1]!), b = sample(times[i]!), t = times[i]!;
    assert.ok(Math.hypot(b.car.x - a.car.x, b.car.z - a.car.z) < 0.9, `mobil melompat t=${t}`);
    for (const w of WHO) if (!a.actors[w].seated && !b.actors[w].seated) {
      assert.ok(Math.hypot(b.actors[w].x - a.actors[w].x, b.actors[w].z - a.actors[w].z) < 0.2, `${w} melompat t=${t}`);
    }
    if (!CUTS.some((c) => times[i - 1]! < c && t >= c)) {
      assert.ok(Math.hypot(...a.camera.eye.map((v, k) => b.camera.eye[k]! - v)) < 0.9, `kamera melompat t=${t}`);
    }
  }
});

test('alur cerita: bertiga di mobil, turun, orang tua pulang, santri tetap', () => {
  for (const t of [1, 10, 20, 24]) assert.ok(WHO.every((w) => sample(t).actors[w].seated), `t=${t}`);
  assert.equal(sample(24.5).car.speed, 0);
  assert.ok(sample(34).car.door > 0.99 && WHO.every((w) => !sample(34).actors[w].seated));
  const end = sample(DURATION);
  assert.ok(end.actors.ayah.seated && end.actors.ibu.seated && !end.actors.santri.seated);
  assert.ok(end.car.z < -60, 'mobil sudah meninggalkan pesantren');
  assert.ok(end.actors.santri.z > 1, 'santri berjalan menuju gerbang dalam');
});

test('kamera akhir berada di belakang santri (third person)', () => {
  const f = sample(DURATION), s = f.actors.santri;
  const behind = (f.camera.eye[0]! - s.x) * Math.sin(s.yaw) + (f.camera.eye[2]! - s.z) * Math.cos(s.yaw);
  assert.ok(behind < -3 && f.camera.eye[1]! > 1.8);
});

test('mobil tidak menabrak tokoh yang berdiri', () => {
  for (const t of times) {
    const f = sample(t);
    if (f.car.speed < 0.1) continue;
    for (const w of WHO) {
      const a = f.actors[w];
      if (a.seated) continue;
      const dx = a.x - f.car.x, dz = a.z - f.car.z, c = Math.cos(f.car.heading), s = Math.sin(f.car.heading);
      assert.ok(Math.abs(c * dx - s * dz) > 1.2 || Math.abs(s * dx + c * dz) > 2.4, `${w} tertabrak t=${t}`);
    }
  }
  assert.ok(DEPART.length > 10);
});

test('dialog tidak tumpang tindih dan ketiga tokoh berbicara', () => {
  for (let i = 1; i < LINES.length; i++) assert.ok(LINES[i]!.from >= LINES[i - 1]!.to);
  assert.deepEqual(new Set(LINES.map((l) => l.who)), new Set(WHO));
});

test('semua animasi menghasilkan matriks valid; langkah pakaian panjang lebih kecil', () => {
  for (const anim of ['idle', 'walk', 'talk', 'wave', 'bow', 'sit'] as Anim[]) {
    for (const m of Object.values(pose(anim, 1.234, { distance: 0.34 }))) assert.ok([...m].every(Number.isFinite), anim);
  }
  const swing = (longGarment: boolean) => Math.abs(pose('walk', 0, { distance: 0.34, longGarment }).legL[6]!);
  assert.ok(swing(true) < swing(false) / 2 && swing(true) > 0);
});
