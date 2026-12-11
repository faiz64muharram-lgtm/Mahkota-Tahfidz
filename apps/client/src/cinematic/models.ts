// Mobil dan lingkungan pesantren procedural (placeholder sampai asset glTF tersedia).
import type { Surface } from '../character/buildCharacter.ts';
import { ellipsoid, loft, move, tube, type Mesh, type Ring } from '../studio/geometry.ts';

export interface Piece { mesh: Mesh; color: string; surface: Surface; }
export const piece = (mesh: Mesh, color: string, surface: Surface = 'cloth'): Piece => ({ mesh, color, surface });

/** Menggabungkan mesh sewarna agar draw call sedikit. */
export function batch(pieces: Piece[]): Piece[] {
  const groups = new Map<string, Piece>();
  for (const p of pieces) {
    const key = `${p.color}|${p.surface}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { color: p.color, surface: p.surface, mesh: { positions: [], indices: [] } }));
    const offset = g.mesh.positions.length / 3;
    for (const v of p.mesh.positions) g.mesh.positions.push(v);
    for (const i of p.mesh.indices) g.mesh.indices.push(i + offset);
  }
  return [...groups.values()];
}

/** Balok bersudut membulat, dengan tutup atas. */
export const block = (x: number, y0: number, y1: number, z: number, hx: number, hz: number, exp = 9): Mesh =>
  // Cincin di dekat tepi atas menjaga dinding tetap rata walau tanpa penghalusan (hemat segitiga).
  move(loft([[y0, hx, hz], [Math.max(y0, y1 - 0.06), hx, hz], [y1 - 0.015, hx, hz], [y1, hx * 0.97, hz * 0.97], [y1 + 0.001, 0, 0]], { exp, seg: 32, steps: 1 }), x, 0, z);
/** Bidang berujung lancip untuk pintu dan jendela lengkung. */
export const arch = (x: number, y: number, z: number, w: number, h: number, depth = 0.08): Mesh =>
  move(loft([[y, w, depth], [y + h * 0.35, w, depth], [y + h * 0.62, w * 0.95, depth], [y + h * 0.84, w * 0.64, depth], [y + h, 0.01, depth * 0.5]], { exp: 7, seg: 28 }), x, 0, z);
const DOME: [number, number][] = [[0, 0.88], [0.35, 0.99], [0.75, 1.03], [1.25, 0.86], [1.68, 0.5], [1.98, 0.15], [2.3, 0]];
const dome = (x: number, y: number, z: number, s: number): Piece[] => [
  piece(move(loft(DOME.map(([h, r]) => [y + h * s, r * s, r * s] as Ring), { seg: 40 }), x, 0, z), '#1f7058', 'leather'),
  piece(ellipsoid([x, y + 2.45 * s, z], [0.1 * s, 0.22 * s, 0.1 * s], 14), '#d2ac5a', 'gold'),
];

export function carBody(): Piece[] {
  const paint = '#8fb4c9';
  const pillars: Piece[] = [];
  for (const x of [-1, 1]) {
    for (const [z0, z1] of [[1.08, 0.78], [-0.22, -0.22], [-1.66, -1.46]] as const) {
      pillars.push(piece(tube([[x * 0.86, 0.97, z0, 0.045], [x * 0.74, 1.69, z1, 0.04]], 10), paint, 'gloss'));
    }
  }
  return batch([
    piece(loft([[0.34, 0.86, 2.08], [0.5, 0.96, 2.22], [0.78, 0.95, 2.2], [0.95, 0.9, 2.12], [1.0, 0.84, 2.03], [1.001, 0, 0]], { exp: 5 }), paint, 'gloss'),
    piece(loft([[1.66, 0.77, 1.17, -0.34], [1.72, 0.76, 1.15, -0.34], [1.78, 0.6, 0.96, -0.34], [1.8, 0, 0, -0.34]], { exp: 4 }), paint, 'gloss'),
    ...pillars,
    piece(block(0, 0.34, 0.52, 2.16, 0.92, 0.1, 4), '#2c3238', 'leather'),
    piece(block(0, 0.34, 0.52, -2.16, 0.92, 0.1, 4), '#2c3238', 'leather'),
    ...[-0.62, 0.62].flatMap((x) => [
      piece(ellipsoid([x, 0.74, 2.19], [0.19, 0.09, 0.05], 20), '#fff4cf', 'gloss'),
      piece(ellipsoid([x, 0.76, -2.19], [0.17, 0.08, 0.05], 20), '#b8332c', 'gloss'),
    ]),
  ]);
}
/** Daun pintu; koordinat relatif terhadap engsel di tepi depan. side: 1 = kiri (+x). */
export function carDoor(side: 1 | -1, length: number): Piece[] {
  return batch([
    piece(block(side * 0.005, 0.5, 1.0, -length / 2, 0.035, length / 2, 6), '#7ea6bd', 'gloss'),
    piece(tube([[side * 0.055, 0.87, -length + 0.12, 0.016], [side * 0.055, 0.87, -length + 0.32, 0.016]], 8), '#dfe5e8', 'gold'),
  ]);
}
/** Roda dengan pusat di titik asal, sumbu x. */
export function carWheel(): Piece[] {
  return batch([
    piece(tube([[-0.14, 0, 0, 0.29], [-0.11, 0, 0, 0.37], [0.11, 0, 0, 0.37], [0.14, 0, 0, 0.29]], 28), '#1d1e21', 'leather'),
    ...[-1, 1].flatMap((s) => [
      piece(ellipsoid([s * 0.2, 0, 0], [0.05, 0.2, 0.2], 24), '#c9d1d6', 'gold'),
      piece(tube([[s * 0.25, -0.17, 0, 0.025], [s * 0.25, 0.17, 0, 0.025]], 8), '#596168', 'leather'),
      piece(tube([[s * 0.25, 0, -0.17, 0.025], [s * 0.25, 0, 0.17, 0.025]], 8), '#596168', 'leather'),
    ]),
  ]);
}

function gate(z: number, half: number, height: number): Piece[] {
  const out: Piece[] = [];
  for (const s of [-1, 1]) {
    out.push(piece(block(s * (half + 0.55), 0, height, z, 0.55, 0.55), '#efe3c8'));
    out.push(piece(block(s * (half + 0.55), height, height + 0.25, z, 0.72, 0.72), '#1f7058', 'leather'));
    out.push(...dome(s * (half + 0.55), height + 0.25, z, 0.5));
  }
  const top = height + 1.9, base = height - 0.7;
  for (const [lift, radius, color] of [[0, 0.24, '#efe3c8'], [0.36, 0.09, '#d2ac5a']] as const) {
    for (const s of [-1, 1]) out.push(piece(tube([[s * half, base + lift, z, radius], [s * half * 0.88, base + 1.25 + lift, z, radius],
      [s * half * 0.45, top - 0.35 + lift, z, radius], [0, top + lift, z, radius]], 14), color, color === '#d2ac5a' ? 'gold' : 'cloth'));
  }
  out.push(piece(ellipsoid([0, top + 0.85, z], [0.2, 0.34, 0.2], 16), '#d2ac5a', 'gold'));
  return out;
}

/** Posisi pintu asrama (selisih z dari pusat): di antara dua tiang serambi. */
export const dormDoorZ = (length: number): number => {
  const posts = Math.floor((length - 0.2) / 4.4) + 1;
  return -length / 2 + 0.2 + 4.4 * (Math.floor(posts / 2) - 0.5);
};
function dormitory(x: number, z: number, length: number, floors: number, roof: string, hollow = false): Piece[] {
  const h = floors * 2.7, face = x > 0 ? -1 : 1;
  const loftPiece = piece(loft([[h + 0.35, 3.75, length / 2 + 0.2], [h + 1.25, 2.2, length / 2 - 0.8], [h + 1.8, 0.15, length / 2 - 2], [h + 1.81, 0, 0]], { exp: 6 }), roof, 'leather');
  const out: Piece[] = [
    // Berongga: dinding, lantai, dan isi dibuat oleh world/buildingModels.ts.
    ...(hollow ? [] : [piece(block(x, 0, h, z, 3.6, length / 2), '#f0e6d2')]),
    piece(block(x, h, h + 0.35, z, 4.05, length / 2 + 0.45), roof, 'leather'),
    { ...loftPiece, mesh: move(loftPiece.mesh, x, 0, z) },
  ];
  for (let f = 0; f < floors; f++) {
    out.push(piece(block(x + face * 3.9, f * 2.7 + 2.45, f * 2.7 + 2.62, z, 0.7, length / 2), '#d9c7a3'));
    for (let wz = -length / 2 + 1.3; wz <= length / 2 - 1.2; wz += 2.2) {
      if (hollow && f === 0 && Math.abs(wz - dormDoorZ(length)) < 1.4) continue; // tempat pintu
      const frame = move(arch(0, 0, 0, 0.62, 1.72), 0, 0, 0), glass = arch(0, 0, 0, 0.47, 1.52);
      const place = (m: Mesh, offset: number, y: number) => ({
        indices: m.indices,
        positions: m.positions.flatMap((_, i) => (i % 3 ? [] : [x + face * (offset + m.positions[i + 2]!), y + m.positions[i + 1]!, z + wz + m.positions[i]!])),
      });
      out.push(piece(place(frame, 3.6, f * 2.7 + 0.55), '#1f7058', 'leather'), piece(place(glass, 3.66, f * 2.7 + 0.63), '#294c5c', 'gloss'));
    }
  }
  for (let cz = -length / 2 + 0.2; cz <= length / 2; cz += 4.4) out.push(piece(tube([[x + face * 4.4, 0, z + cz, 0.13], [x + face * 4.4, h - 0.25, z + cz, 0.12]], 10), '#efe3c8'));
  return out;
}

function mosque(z: number, hollow = false): Piece[] {
  const out: Piece[] = [
    piece(block(0, 0, 0.5, z, 15, 9.5), '#cdbb95'),
    // Berongga: dinding dan isi dibuat oleh world/buildingModels.ts.
    ...(hollow ? [] : [piece(block(0, 0.5, 6.6, z + 0.5, 11, 6.5), '#f3ead7')]),
    piece(block(0, 6.6, 7.1, z + 0.5, 11.5, 7), '#1f7058', 'leather'),
    piece(block(0, 7.1, 8.6, z + 0.5, 5, 4.6, 3), '#f3ead7'),
    ...dome(0, 8.6, z + 0.5, 4.4),
  ];
  for (const s of [-1, 1]) {
    out.push(...dome(s * 7.7, 7.1, z - 3, 1.7));
    out.push(piece(move(loft([[0, 1.05, 1.05], [8, 0.82, 0.82], [15.5, 0.7, 0.7]]), s * 14, 0, z - 5), '#f3ead7'));
    for (const y of [10.5, 15]) out.push(piece(move(loft([[y - 0.3, 0.85, 0.85], [y, 1.3, 1.3], [y + 0.25, 1.25, 1.25], [y + 0.26, 0, 0]]), s * 14, 0, z - 5), '#d9c7a3'));
    out.push(...dome(s * 14, 15.5, z - 5, 0.82));
  }
  for (let x = -8; x <= 8; x += 4) {
    if (hollow && x === 0) continue; // pintu utama
    const wide = x === 0 ? 1.5 : 1.05, tall = x === 0 ? 4.9 : 3.9;
    out.push(piece(arch(x, 0.5, z - 6.05, wide + 0.25, tall + 0.3), '#d2ac5a', 'gold'), piece(arch(x, 0.5, z - 6.12, wide, tall), '#244a58', 'gloss'));
  }
  return out;
}

/** Pohon di dalam kompleks; juga dipakai untuk tabrakan di dunia. */
export const CAMPUS_TREES: readonly (readonly [number, number])[] = [[-11.5, -28], [11.5, -29], [-12, -1], [12.5, -2], [-9, 12], [9.5, 13], [-14, 27], [15, 30], [-22, 34], [23, 36], [-33, -20], [34, -8]];

/** hollow: bangunan tanpa badan padat (dibuat berongga oleh dunia); ground=false: tanah dibuat sendiri oleh dunia (berlubang untuk kolam). */
export function environment(opts: { hollow?: boolean; ground?: boolean } = {}): Piece[] {
  const hollow = opts.hollow ?? false;
  const out: Piece[] = [
    ...(opts.ground === false ? [] : [piece(loft([[0, 230, 230], [0.001, 0, 0]], { seg: 64 }), '#5f8a47')]),
    piece(block(0, -0.1, 0.012, -95, 3.9, 62, 20), '#5b5d60'),
    piece(block(0, -0.1, 0.016, -12, 12.5, 21, 14), '#9c8d72'),
    piece(block(0, -0.1, 0.024, 22, 3.4, 15, 14), '#b6a889'),
  ];
  for (let z = -31; z <= 7; z += 2.5) out.push(piece(block(0, 0, 0.021, z, 12.5, 0.035, 20), '#85775f'));
  for (let x = -10; x <= 10; x += 2.5) out.push(piece(block(x, 0, 0.022, -12, 0.035, 21, 20), '#85775f'));
  for (let z = -150; z < -37; z += 6) out.push(piece(block(0, 0, 0.022, z, 0.09, 1.4, 6), '#efe9d6'));
  // Pagar depan dan dua gerbang.
  for (const s of [-1, 1]) {
    out.push(piece(block(s * 20.5, 0, 2.1, -34, 14.8, 0.28), '#eadfc4'), piece(block(s * 20.5, 2.1, 2.32, -34, 15, 0.38), '#1f7058', 'leather'));
    out.push(piece(block(s * 9.2, 0, 1.15, 6, 4.4, 0.24), '#eadfc4'), piece(block(s * 9.2, 1.15, 1.32, 6, 4.5, 0.32), '#1f7058', 'leather'));
  }
  out.push(...gate(-34, 4.6, 4.8), ...gate(6, 3.7, 4.1), ...mosque(41, hollow));
  out.push(...dormitory(22, -14, 17, 3, '#8d4f36', hollow), ...dormitory(-22, -10, 19, 2, '#35667d', hollow), ...dormitory(24, 14, 13, 2, '#71683f', hollow), ...dormitory(-24, 17, 15, 3, '#2f6b55', hollow));

  // Pohon, semak, dan bukit. Angka acak tetap agar hasil selalu sama.
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tree = (x: number, z: number, s: number) => {
    out.push(piece(tube([[x, 0, z, 0.2 * s], [x + 0.08 * s, 1.5 * s, z, 0.14 * s], [x, 2.7 * s, z, 0.1 * s]], 8), '#6b4a30'));
    const greens = ['#3f7a38', '#4c8a3c', '#35682f'];
    ([[0, 3.35, 0, 1.15], [0.8, 2.8, 0.35, 0.8], [-0.75, 2.95, -0.3, 0.85], [0.1, 3.95, -0.2, 0.7]] as const).forEach(([ox, oy, oz, r], i) =>
      out.push(piece(ellipsoid([x + ox * s, oy * s, z + oz * s], [r * s, r * 0.82 * s, r * s], 12), greens[(i + Math.floor(random() * 3)) % 3]!)));
  };
  for (let z = -146; z < -40; z += 5.5) for (const s of [-1, 1]) {
    tree(s * (7.5 + random() * 3), z + random() * 2, 0.85 + random() * 0.45);
    if (random() > 0.35) tree(s * (14 + random() * 15), z + random() * 4, 0.9 + random() * 0.7);
  }
  for (const [x, z] of CAMPUS_TREES) tree(x, z, 0.9 + random() * 0.4);
  for (let i = 0; i < 46; i++) {
    const s = i % 2 ? 1 : -1;
    out.push(piece(ellipsoid([s * (4.6 + random() * 0.5), 0.2, 7.5 + (i >> 1) * 1.15], [0.42, 0.34, 0.42], 10), '#3c7433'));
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2, r = 150 + random() * 35;
    // Bukit di sisi utara digeser menjauh agar tidak menimpa kawasan arena.
    out.push(piece(ellipsoid([Math.sin(a) * r, -4, -40 + Math.cos(a) * r + Math.max(0, Math.cos(a)) * 80], [34 + random() * 22, 14 + random() * 17, 30], 24), i % 2 ? '#557b55' : '#4a6f55'));
  }
  return batch(out);
}
