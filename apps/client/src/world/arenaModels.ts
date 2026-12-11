// Lima belas arena (tiga level juz berwarna beda) tahfidz: lantai, pagar, gerbang, meja, dua kursi berhadapan, dan cahaya hijau lembut.
import { arch, block, piece, type Piece } from '../cinematic/models.ts';
import { ARENA_HX, ARENA_HZ, ARENAS, arenaLevel, chair } from '../arena/layout.ts';
import { ellipsoid, move, tube, type Mesh } from '../studio/geometry.ts';
import { ARENA_DOOR, ARENA_WALLS } from './map.ts';

const LEVEL_COLOR = ['#1f7058', '#1f5f86', '#6c3f86'] as const;
const CREAM = '#efe3c8', GREEN = '#1f7058', GOLD = '#d2ac5a', WOOD = '#7a4f30';

function pavilion(id: number, x: number, z: number): Piece[] {
  const tint = LEVEL_COLOR[arenaLevel(id) - 1]!;
  const out: Piece[] = [
    piece(block(x, -0.1, 0.03, z, ARENA_HX - 0.1, ARENA_HZ - 0.1, 24), tint),
    piece(block(x, -0.1, 0.036, z, ARENA_HX - 0.7, ARENA_HZ - 0.7, 24), '#d8c9a6'),
    piece(block(x, -0.1, 0.042, z, 2.6, 1.9, 24), '#2d6a55'),
    // Jalan masuk dari gerbang.
    piece(block(x, -0.1, 0.038, z - ARENA_HZ - 1.4, ARENA_DOOR, 1.5, 20), '#b6a889'),
  ];
  // Bintang delapan dari titik emas di sekeliling meja.
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2, r = i % 8 === 0 ? 3.9 : i % 4 === 0 ? 2.95 : 3.35;
    out.push(piece(ellipsoid([x + Math.sin(a) * r, 0.045, z + Math.cos(a) * r], [0.07, 0.012, 0.07], 6), GOLD, 'gold'));
  }
  const pillar = (px: number, pz: number, height: number) => out.push(
    piece(tube([[px, 0, pz, 0.2], [px, height, pz, 0.17]], 8), CREAM),
    piece(ellipsoid([px, height + 0.16, pz], [0.28, 0.24, 0.28], 10), tint, 'leather'),
    piece(ellipsoid([px, height + 0.46, pz], [0.05, 0.13, 0.05], 6), GOLD, 'gold'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pillar(x + sx * ARENA_HX, z + sz * ARENA_HZ, 2.5);
  // Gerbang lengkung di pintu.
  const front = z - ARENA_HZ;
  for (const s of [-1, 1]) pillar(x + s * (ARENA_DOOR + 0.12), front, 2.9);
  out.push(piece(tube([[x - ARENA_DOOR, 2.6, front, 0.09], [x - 1.1, 3.25, front, 0.09], [x, 3.55, front, 0.09], [x + 1.1, 3.25, front, 0.09], [x + ARENA_DOOR, 2.6, front, 0.09]], 8), GOLD, 'gold'));
  // Penanda nomor: satu manik emas untuk tiap nomor (label teks ditampilkan oleh antarmuka).
  const beads = ((id - 1) % 5) + 1;
  for (let i = 0; i < beads; i++) out.push(piece(ellipsoid([x + (i - (beads - 1) / 2) * 0.24, 3.82, front], [0.08, 0.08, 0.08], 6), GOLD, 'gold'));
  // Dinding hias di belakang dengan tiga lengkung.
  const back = z + ARENA_HZ;
  out.push(piece(block(x, 1.5, 3.1, back, 2.7, 0.14, 20), CREAM), piece(block(x, 3.1, 3.3, back, 2.9, 0.22, 20), tint, 'leather'));
  for (const dx of [-1.7, 0, 1.7]) {
    const tall = dx ? 1.1 : 1.35;
    out.push(piece(arch(x + dx, 1.58, back - 0.17, 0.55, tall + 0.12), GOLD, 'gold'), piece(arch(x + dx, 1.58, back - 0.22, 0.43, tall), '#244a58', 'gloss'));
  }
  return out;
}

/** Meja dengan rehal dan mushaf tertutup, serta dua kursi berhadapan. */
function furniture(id: number, x: number, z: number): Piece[] {
  const out: Piece[] = [
    piece(block(x, 0.72, 0.78, z, 0.5, 0.45, 12), WOOD, 'leather'),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => piece(tube([[x + sx * 0.4, 0, z + sz * 0.35, 0.04], [x + sx * 0.4, 0.73, z + sz * 0.35, 0.04]], 6), WOOD, 'leather'))),
    ...[-1, 1].map((s) => piece(tube([[x - 0.16, 0.79, z + s * 0.12, 0.018], [x + 0.16, 0.9, z + s * 0.12, 0.018]], 6), '#5c3a22', 'leather')),
    piece(block(x, 0.87, 0.93, z, 0.14, 0.19, 10), GREEN, 'leather'),
    piece(ellipsoid([x, 0.935, z], [0.05, 0.006, 0.05], 8), GOLD, 'gold'),
  ];
  for (const seat of [0, 1]) {
    const c = chair(id, seat), away = seat === 0 ? -1 : 1;
    out.push(piece(block(c.x, 0.4, 0.48, c.z, 0.27, 0.27, 10), GREEN, 'leather'));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(piece(tube([[c.x + sx * 0.21, 0, c.z + sz * 0.21, 0.035], [c.x + sx * 0.21, 0.41, c.z + sz * 0.21, 0.035]], 6), WOOD, 'leather'));
    out.push(piece(block(c.x + away * 0.31, 0.44, 1.2, c.z, 0.045, 0.27, 8), WOOD, 'leather'), piece(ellipsoid([c.x + away * 0.31, 1.25, c.z], [0.06, 0.06, 0.24], 8), GOLD, 'gold'));
  }
  return out;
}

function walls(): Piece[] {
  return ARENA_WALLS.flatMap((w) => [
    piece(block(w.x, 0, w.top - 0.14, w.z, w.hx, w.hz, 20), CREAM),
    piece(block(w.x, w.top - 0.14, w.top, w.z, w.hx + 0.05, w.hz + 0.05, 20), GREEN, 'leather'),
  ]);
}

export const arenaPieces = (): Piece[] => [
  ...ARENAS.flatMap((a) => [...pavilion(a.id, a.x, a.z), ...furniture(a.id, a.x, a.z)]),
  ...walls(),
  // Jalan penghubung kawasan arena dengan kompleks utama.
  piece(block(0, -0.1, 0.02, 72.6, 50, 1.3, 20), '#b6a889'),
  piece(block(0, -0.1, 0.02, 88.5, 50, 1.3, 20), '#b6a889'),
  ...[-50, -30, 30, 50].map((x) => piece(block(x, -0.1, 0.021, 80.5, 1.1, 9, 20), '#b6a889')),
];

/** Lingkaran cahaya di lantai dan butiran cahaya, relatif terhadap pusat arena. */
export function auraMeshes(): { ring: Mesh; sparks: Mesh } {
  const ring: Mesh = { positions: [], indices: [] };
  const SEG = 48;
  // Cincin datar lalu dinding rendah; shader memudarkannya ke atas.
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    ring.positions.push(s * 2.0, 0.06, c * 2.0, s * 2.5, 0.06, c * 2.5, s * 2.5, 0.7, c * 2.5);
    if (i < SEG) for (const [p, q] of [[0, 1], [1, 2]]) {
      const k = i * 3;
      ring.indices.push(k + p!, k + q!, k + 3 + p!, k + q!, k + 3 + q!, k + 3 + p!);
    }
  }
  const sparks: Mesh = { positions: [], indices: [] };
  for (let i = 0; i < 18; i++) {
    const a = i * 2.399, r = 1.1 + (i % 6) * 0.3;
    const dot = move(ellipsoid([0, 0, 0], [0.022, 0.032, 0.022], 5), Math.sin(a) * r, 0.2 + ((i * 7) % 10) * 0.07, Math.cos(a) * r);
    const offset = sparks.positions.length / 3;
    sparks.positions.push(...dot.positions);
    sparks.indices.push(...dot.indices.map((n) => n + offset));
  }
  return { ring, sparks };
}
