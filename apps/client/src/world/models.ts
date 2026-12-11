// Area tambahan di dunia: kantin, lapangan, kolam, taman, dan jalan setapak (placeholder).
import { batch, block, environment, piece, type Piece } from '../cinematic/models.ts';
import { arenaPieces } from './arenaModels.ts';
import { boardPieces } from './boardModels.ts';
import { parkourPieces } from './parkourModels.ts';
import { madingPieces } from './madingModels.ts';
import { buildingPieces } from './buildingModels.ts';
import { HOLE_WALL_BOTTOM, HOLE_WALL_TOP, SECRET_CEILING, SECRET_FLOOR, SECRET_HOLE, SECRET_ITEMS, SECRET_ROOM, SECRET_STEPS } from './secret.ts';
import { SLIDE, SLIDE_STEPS, POOL_FLOOR, POOL_STEPS, RIM_TOP, WATER_Y, slideAt } from './pool.ts';
import { ellipsoid, loft, move, parametric, tube, type Mesh } from '../studio/geometry.ts';
import { BENCHES, BOUNDS, CANTEEN, FIELD, GARDEN } from './map.ts';
import { POOL } from './pool.ts';

const path = (x: number, z: number, hx: number, hz: number): Piece => piece(block(x, -0.1, 0.02, z, hx, hz, 20), '#b6a889');

function canteen(): Piece[] {
  const { x, z } = CANTEEN;
  const out: Piece[] = [
    piece(block(x + 0.5, -0.1, 0.03, z, 6, 6.2, 16), '#9c8d72'),
    piece(block(x - 0.4, 0, 1.1, z - 1, 0.35, 2.6), '#8a5a36', 'leather'),
    piece(block(x - 0.6, 3.2, 3.5, z, 4.6, 5.6), '#8d4f36', 'leather'),
    piece(block(x - 0.96, 1.2, 2.5, z - 2.9, 0.04, 2.3, 12), '#2b3a34', 'leather'),
  ];
  for (const dz of [-4.6, 4.6]) out.push(piece(tube([[x + 2.2, 0, z + dz, 0.14], [x + 2.2, 3.25, z + dz, 0.13]], 10), '#efe3c8'));
  for (let i = -2; i <= 1; i++) out.push(piece(ellipsoid([x - 0.4, 1.22, z - 1 + i * 1.1], [0.2, 0.12, 0.2], 12), i % 2 ? '#d2ac5a' : '#c9d1d6', 'gold'));
  return out;
}

function field(): Piece[] {
  const { x, z, hx, hz } = FIELD;
  const line = (cx: number, cz: number, lx: number, lz: number) => piece(block(cx, 0, 0.035, cz, lx, lz, 20), '#efe9d6');
  const out: Piece[] = [
    piece(block(x, -0.1, 0.025, z, hx, hz, 20), '#4d8a3a'),
    line(x - hx + 0.2, z, 0.07, hz - 0.2), line(x + hx - 0.2, z, 0.07, hz - 0.2),
    line(x, z - hz + 0.2, hx - 0.2, 0.07), line(x, z + hz - 0.2, hx - 0.2, 0.07), line(x, z, hx - 0.2, 0.07),
  ];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    out.push(piece(ellipsoid([x + Math.sin(a) * 3, 0.035, z + Math.cos(a) * 3], [0.16, 0.012, 0.16], 8), '#efe9d6'));
  }
  for (const s of [-1, 1]) {
    const gz = z + s * (hz - 1);
    out.push(piece(tube([[x - 2.4, 0, gz, 0.07], [x - 2.4, 2.1, gz, 0.07]], 8), '#f4f4f0'));
    out.push(piece(tube([[x + 2.4, 0, gz, 0.07], [x + 2.4, 2.1, gz, 0.07]], 8), '#f4f4f0'));
    out.push(piece(tube([[x - 2.4, 2.1, gz, 0.07], [x + 2.4, 2.1, gz, 0.07]], 8), '#f4f4f0'));
  }
  return out;
}

import { cuboid } from './buildingModels.ts';

/** Tanah berlubang di kolam: empat petak persegi mengelilingi bak. */
function ground(): Piece[] {
  const R = 230, x0 = POOL.x - POOL.hx, x1 = POOL.x + POOL.hx, z0 = POOL.z - POOL.hz, z1 = POOL.z + POOL.hz;
  const rect = (ax: number, bx: number, az: number, bz: number) => piece(cuboid((ax + bx) / 2, (az + bz) / 2, (bx - ax) / 2, (bz - az) / 2, -0.4, 0), '#5f8a47');
  return [rect(-R, x0, -R, R), rect(x1, R, -R, R), rect(x0, x1, z1, R), rect(x0, x1, -R, z0)];
}

/** Dasar bak: lubang tangga ke ruang rahasia dibiarkan terbuka. */
function poolFloor(): Piece[] {
  const { x, z, hx, hz } = POOL, H = SECRET_HOLE, y0 = POOL_FLOOR - 0.2, c = '#bfe3ea';
  const r = (xa: number, xb: number, za: number, zb: number) => piece(cuboid((xa + xb) / 2, (za + zb) / 2, (xb - xa) / 2, (zb - za) / 2, y0, POOL_FLOOR), c);
  return [r(x - hx, H.x0, z - hz, z + hz), r(H.x1, x + hx, z - hz, z + hz), r(H.x0, H.x1, z - hz, H.z0), r(H.x0, H.x1, H.z1, z + hz)];
}

/** Ruang rahasia: lantai, dinding, tangga, lampu mutiara, dan tiga tempat relik. */
function secretRoom(): Piece[] {
  const R = SECRET_ROOM, H = SECRET_HOLE, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, hx = (R.x1 - R.x0) / 2, hz = (R.z1 - R.z0) / 2, hcz = (H.z0 + H.z1) / 2;
  const out: Piece[] = [
    piece(cuboid(cx, cz, hx, hz, SECRET_FLOOR - 0.3, SECRET_FLOOR), '#2f6168', 'leather'),
    piece(cuboid(cx, cz, hx - 0.4, hz - 0.4, SECRET_FLOOR, SECRET_FLOOR + 0.02), '#7b3b3b'),
    piece(cuboid(cx, R.z0 - 0.15, hx + 0.3, 0.15, SECRET_FLOOR, SECRET_CEILING), '#d9c9a3'), piece(cuboid(cx, R.z1 + 0.15, hx + 0.3, 0.15, SECRET_FLOOR, SECRET_CEILING), '#d9c9a3'),
    piece(cuboid(R.x0 - 0.15, cz, 0.15, hz, SECRET_FLOOR, SECRET_CEILING), '#d9c9a3'), piece(cuboid(R.x1 + 0.15, cz, 0.15, hz, SECRET_FLOOR, SECRET_CEILING), '#d9c9a3'),
    // Pelataran, tangga, dan dinding lubang.
    piece(cuboid(H.x1 + 0.3, hcz, 0.3, (H.z1 - H.z0) / 2, SECRET_FLOOR, POOL_FLOOR), '#cfe8ee'),
    ...SECRET_STEPS.map((st) => piece(cuboid(st.x, hcz, 0.3, (H.z1 - H.z0) / 2, SECRET_FLOOR, st.top), '#cfe8ee')),
    piece(cuboid((H.x0 + H.x1) / 2, H.z0 - 0.1, (H.x1 - H.x0) / 2, 0.1, SECRET_FLOOR, HOLE_WALL_TOP), '#8fb9b4'),
    piece(cuboid((H.x0 + H.x1) / 2, H.z1 + 0.1, (H.x1 - H.x0) / 2, 0.1, SECRET_FLOOR, HOLE_WALL_TOP), '#8fb9b4'),
    piece(cuboid(H.x0 - 0.1, hcz, 0.1, (H.z1 - H.z0) / 2, HOLE_WALL_BOTTOM, HOLE_WALL_TOP), '#8fb9b4'),
  ];
  // Lampu mutiara di langit-langit.
  for (const lx of [-45.5, -42.5]) for (const lz of [43, 47.5]) out.push(piece(ellipsoid([lx, SECRET_CEILING - 0.12, lz], [0.28, 0.2, 0.28], 10), '#fff6d8', 'gloss'));
  // Tiga tempat relik: sepatu, jimat, mutiara.
  for (const [k, it] of SECRET_ITEMS.entries()) {
    const top = SECRET_FLOOR + 0.9;
    out.push(piece(cuboid(it.x, it.z, 0.42, 0.42, SECRET_FLOOR, SECRET_FLOOR + 0.8), '#8a6a46', 'leather'), piece(cuboid(it.x, it.z, 0.5, 0.5, SECRET_FLOOR + 0.8, top), '#d2ac5a', 'gold'));
    if (k === 0) out.push(piece(cuboid(it.x - 0.12, it.z, 0.1, 0.22, top, top + 0.14), '#35a0c9', 'gloss'), piece(cuboid(it.x + 0.14, it.z, 0.1, 0.22, top, top + 0.14), '#35a0c9', 'gloss'));
    else if (k === 1) out.push(piece(ellipsoid([it.x, top + 0.3, it.z], [0.16, 0.3, 0.06], 10), '#e5c47a', 'gold'));
    else out.push(piece(ellipsoid([it.x, top + 0.24, it.z], [0.2, 0.2, 0.2], 12), '#fbf7ee', 'gloss'));
  }
  return out;
}

function pool(): Piece[] {
  const { x, z, hx, hz } = POOL;
  const out: Piece[] = [
    // Lantai bak, permukaan air (di bawah tanah: bak dilubangi di tanah), dan dek ubin di sekeliling.
    ...poolFloor(),
    piece(cuboid(x, z, hx, hz, WATER_Y - 0.08, WATER_Y), '#3d93b0', 'gloss'),
  ];
  // Dek ubin dibuat empat petak (berlubang di bak) supaya air terlihat.
  const ex = hx + 4.2, ez = hz + 3.6, deck = (cx: number, cz: number, dx: number, dz: number) => out.push(piece(cuboid(cx, cz, dx, dz, -0.1, 0.02), '#e9dfc6'));
  for (const sg of [-1, 1]) {
    deck(x, z + sg * ((hz + 0.6 + ez) / 2), ex, (ez - hz - 0.6) / 2);
    deck(x + sg * ((hx + 0.6 + ex) / 2), z, (ex - hx - 0.6) / 2, hz + 0.6);
  }
  // Bibir kolam (juga dinding bak): sama dengan tabrakannya.
  for (const sgn of [-1, 1]) {
    out.push(piece(cuboid(x, z + sgn * (hz + 0.3), hx + 0.6, 0.3, POOL_FLOOR - 0.2, RIM_TOP), '#f1e8d0'),
      piece(cuboid(x + sgn * (hx + 0.3), z, 0.3, hz, POOL_FLOOR - 0.2, RIM_TOP), '#f1e8d0'));
  }
  // Tali pembatas lintasan berwarna di permukaan air.
  for (let i = -1; i <= 1; i += 2) for (let k = 0; k < 18; k++) {
    out.push(piece(cuboid(x - hx + 0.5 + k * 1.0, z + i * 2.0, 0.22, 0.05, WATER_Y, WATER_Y + 0.05), k % 2 ? '#d8574a' : '#fbf7ee'));
  }
  // Tangga masuk dengan pegangan.
  for (const st of POOL_STEPS) out.push(piece(cuboid(st.x, st.z, st.hx, st.hz, POOL_FLOOR, st.top), '#cfe8ee'));
  for (const sgn of [-1, 1]) out.push(piece(tube([[x + 6.5 + sgn * 1.3, 0.0, z - hz + 0.1, 0.045], [x + 6.5 + sgn * 1.3, 1.0, z - hz + 0.1, 0.045], [x + 6.5 + sgn * 1.3, 1.0, z - hz + 1.3, 0.045], [x + 6.5 + sgn * 1.3, -0.7, z - hz + 1.3, 0.045]], 8), '#c9d1d6', 'gold'));
  // Kursi santai dan payung di dek.
  for (const dx of [-5, -1.5, 3]) {
    out.push(piece(cuboid(x + dx, z + hz + 2.1, 0.5, 0.9, 0, 0.35), '#d2ac5a', 'leather'), piece(cuboid(x + dx, z + hz + 2.85, 0.5, 0.05, 0.35, 0.95), '#d2ac5a', 'leather'));
  }
  out.push(...slideTower(), ...secretRoom());
  return out;
}

/** Menara perosotan: panggung, tangga kayu, pagar, atap, dan lintasan luncur berbentuk U. */
function slideTower(): Piece[] {
  const { tower, start, endZ } = SLIDE, out: Piece[] = [];
  const t = tower.top, h = tower.half;
  out.push(piece(cuboid(tower.x, tower.z, h, h, t - 0.18, t), '#8a5a36', 'leather'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(piece(tube([[tower.x + sx * (h - 0.12), 0, tower.z + sz * (h - 0.12), 0.12], [tower.x + sx * (h - 0.12), t + 1.5, tower.z + sz * (h - 0.12), 0.1]], 8), '#d8574a'));
  out.push(piece(cuboid(tower.x, tower.z, h + 0.35, h + 0.35, t + 1.5, t + 1.68), '#e0b23f', 'leather'));
  for (const st of SLIDE_STEPS) out.push(piece(cuboid(st.x, st.z, st.hx, st.hz, 0, st.top), '#a8794a', 'leather'));
  // Pagar: utara, timur (sisi barat terbuka untuk tangga), dan dua potong di sisi pintu luncur.
  const rail = (cx: number, cz: number, hx2: number, hz2: number) => out.push(piece(cuboid(cx, cz, hx2, hz2, t + 0.9, t + 1.0), '#c9d1d6', 'gold'), piece(cuboid(cx, cz, hx2, hz2, t + 0.45, t + 0.5), '#c9d1d6', 'gold'));
  rail(tower.x, tower.z + h - 0.05, h, 0.03); rail(tower.x + h - 0.05, tower.z, 0.03, h);
  for (const sg of [-1, 1]) rail(tower.x + sg * 0.95, tower.z - h + 0.05, 0.35, 0.03);
  // Lintasan: permukaan U lebar 1,1 m mengikuti slideAt, dengan dinding tepi.
  const ROWS = 36, W = 0.55;
  const chute = (offset: number, lift: number): Mesh => parametric(ROWS, 6, (v, u) => {
    const p = slideAt(v), w = (u - 0.5) * 2 * W + offset;
    return [start.x + w, p.y - 0.08 + lift + (offset ? 0 : 0.28 * (w / W) * (w / W)), p.z];
  });
  out.push(piece(chute(0, 0), '#3d93b0', 'gloss'));
  for (const sg of [-1, 1]) out.push(piece(parametric(ROWS, 1, (v, u) => { const p = slideAt(v); return [start.x + sg * W + (sg * 0.02), p.y - 0.08 + 0.28 + u * 0.2, p.z]; }), '#e0b23f', 'gloss'));
  // Penyangga lintasan (kaki merah) dan cipratan di air.
  for (let k = 1; k <= 5; k++) {
    const p = slideAt(k / 6);
    out.push(piece(tube([[start.x, 0, p.z, 0.06], [start.x, p.y - 0.1, p.z, 0.06]], 6), '#d8574a'));
  }
  out.push(piece(cuboid(start.x, endZ - 0.4, 0.9, 0.5, WATER_Y, WATER_Y + 0.02), '#cfeaf1', 'gloss'));
  return out;
}

function garden(): Piece[] {
  const { x, z, hx, hz } = GARDEN;
  const out: Piece[] = [
    path(x, z, hx, 1.2), path(x, z, 1.2, hz),
    piece(move(loft([[0, 2.2, 2.2], [0.5, 2.2, 2.2], [0.55, 2.0, 2.0], [0.551, 0, 0]]), x, 0, z), '#e4d8bd'),
    piece(ellipsoid([x, 0.62, z], [1.5, 0.35, 1.5], 20), '#3c7433'),
  ];
  const colors = ['#c8586a', '#e0b23f', '#8e68b5', '#eee8da'];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * hx * 0.55, cz = z + sz * hz * 0.55;
    out.push(piece(block(cx, -0.05, 0.14, cz, 2.6, 1.7, 8), '#6b4a30'));
    for (let i = 0; i < 18; i++) {
      out.push(piece(ellipsoid([cx - 2 + (i % 6) * 0.8, 0.32, cz - 1 + Math.floor(i / 6)], [0.24, 0.2, 0.24], 8), i % 3 === 0 ? '#3f7a38' : colors[(i + sx + sz + 4) % 4]!));
    }
  }
  return out;
}

const benches = (): Piece[] => BENCHES.flatMap(([x, z]) => [
  piece(block(x, 0.36, 0.48, z, 1, 0.3, 8), '#8a5a36', 'leather'),
  ...[-0.8, 0.8].map((dx) => piece(block(x + dx, 0, 0.37, z, 0.07, 0.24, 6), '#3a3f44', 'leather')),
]);

/** Deretan pohon tepat di luar batas jalan, sebagai tepi kompleks. Tidak butuh tabrakan. */
function treeline(): Piece[] {
  const spots: [number, number][] = [];
  for (let z = BOUNDS.minZ; z <= BOUNDS.maxZ + 4; z += 6) spots.push([BOUNDS.minX - 3, z], [BOUNDS.maxX + 3, z]);
  for (let x = BOUNDS.minX; x <= BOUNDS.maxX; x += 6) spots.push([x, BOUNDS.maxZ + 4]);
  return spots.flatMap(([x, z], i) => {
    const s = 1 + (i % 4) * 0.17;
    return [
      piece(tube([[x, 0, z, 0.22 * s], [x, 2.4 * s, z, 0.12 * s]], 6), '#6b4a30'),
      piece(ellipsoid([x, 3.3 * s, z], [1.5 * s, 1.3 * s, 1.5 * s], 10), i % 2 ? '#3f7a38' : '#35682f'),
    ];
  });
}

export function worldPieces(): Piece[] {
  return batch([
    ...environment({ hollow: true, ground: false }), ...ground(), ...buildingPieces(),
    path(-27, -2, 14.5, 1.4), path(23, -2.5, 11, 1.1), path(-18, 29.5, 17, 1.2), path(22, 29.5, 15, 1.2),
    path(-33, 33, 1.2, 4.5), path(36, 33, 1.2, 4.5),
    ...canteen(), ...field(), ...pool(), ...garden(), ...benches(), ...arenaPieces(), ...boardPieces(), ...parkourPieces(), ...madingPieces(), ...treeline(),
  ]);
}
