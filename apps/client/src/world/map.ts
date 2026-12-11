// Tata letak dunia: batas, tabrakan, dan nama area. Data murni agar bisa diuji tanpa WebGL.
// Posisi bangunan lama mengikuti cinematic/models.ts. Satuan meter, +z = ke arah masjid.
import { BOARD } from './board.ts';
import { MADING } from './mading.ts';
import { npcBox, platformBoxes } from './parkour.ts';
import { ARENA_HX, ARENA_HZ, ARENAS, CHAIR_TOP, chair } from '../arena/layout.ts';
import { CAMPUS_TREES } from '../cinematic/models.ts';
import { BUILDING_CIRCLES, BUILDING_COLLIDERS } from './buildings.ts';
import { SECRET_FLOOR, SECRET_STEPS, HOLE_WALL_BOTTOM, HOLE_WALL_TOP, SECRET_HOLE, SECRET_ITEMS, SECRET_ROOM } from './secret.ts';
import { POOL_FLOOR } from './pool.ts';
import { POOL, POOL_STEPS, RIM_TOP, SLIDE, SLIDE_STEPS } from './pool.ts';

export interface Box { kind: 'box'; x: number; z: number; hx: number; hz: number; top: number; seeThrough?: boolean;
  /** Alas benda (bila melayang, mis. perabot lantai atas): pemain yang kepalanya masih di bawah ini bisa lewat di bawahnya. */
  bottom?: number;
  /** Hanya penghalang samping: tidak bisa dipijak (mis. dinding lubang tangga rahasia di dasar kolam). */
  noStand?: boolean; }
export interface Circle { kind: 'circle'; x: number; z: number; r: number; top: number; }
/** `top` adalah tinggi permukaan. Benda yang cukup rendah bisa dinaiki. */
export type Collider = Box | Circle;
export interface Zone { name: string; x: number; z: number; hx: number; hz: number; }

export const BOUNDS = { minX: -60, maxX: 60, minZ: -44, maxZ: 125 };
/** Di depan gerbang dalam, tempat cinematic berakhir. */
export const SPAWN = { x: 0, z: -2, yaw: 0 };

export const CANTEEN = { x: -43, z: -2 };
export const FIELD = { x: 45, z: 4, hx: 11, hz: 17 };
export { POOL };
export const GARDEN = { x: 40, z: 46, hx: 12, hz: 11 };
export const BENCHES: readonly (readonly [number, number])[] = [[35, 43.5], [45, 43.5], [35, 48.5], [45, 48.5], [-36, -6], [-36, 2]];

const box = (x: number, z: number, hx: number, hz: number, top: number): Box => ({ kind: 'box', x, z, hx, hz, top });
const circle = (x: number, z: number, r: number, top: number): Circle => ({ kind: 'circle', x, z, r, top });

/** Tinggi pagar arena: cukup untuk tidak bisa dilompati. */
export const ARENA_WALL = 1.5;
/** Setengah lebar pintu di sisi selatan tiap arena. */
export const ARENA_DOOR = 1.6;
/** Pagar (belakang, kiri, kanan, dan dua potong di samping pintu): dipakai tabrakan dan model. */
export const ARENA_WALLS: readonly Box[] = ARENAS.flatMap((a) => {
  const piece = (ARENA_HX - ARENA_DOOR) / 2;
  return [
    box(a.x, a.z + ARENA_HZ, ARENA_HX + 0.15, 0.15, ARENA_WALL),
    ...[-1, 1].map((s) => box(a.x + s * ARENA_HX, a.z, 0.15, ARENA_HZ, ARENA_WALL)),
    ...[-1, 1].map((s) => box(a.x + s * (ARENA_DOOR + piece), a.z - ARENA_HZ, piece, 0.15, ARENA_WALL)),
  ].map((w) => ({ ...w, seeThrough: true }));
});

/** Ruang rahasia: dinding keliling (menahan pemain di bawah), tangga turun, dinding lubang, dan tempat relik. */
const SECRET_COLLIDERS: readonly Collider[] = (() => {
  const R = SECRET_ROOM, H = SECRET_HOLE, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, hx = (R.x1 - R.x0) / 2, hz = (R.z1 - R.z0) / 2;
  const hcx = (H.x0 + H.x1) / 2, hcz = (H.z0 + H.z1) / 2, hhx = (H.x1 - H.x0) / 2, hhz = (H.z1 - H.z0) / 2;
  const hole = (b: Box): Box => ({ ...b, top: HOLE_WALL_TOP, bottom: HOLE_WALL_BOTTOM, seeThrough: true, noStand: true });
  return [
    // Dinding ruangan: top di bawah dasar kolam, jadi tidak menghalangi pemain yang berenang di atasnya.
    box(cx, R.z0 - 0.15, hx + 0.3, 0.15, -1.8), box(cx, R.z1 + 0.15, hx + 0.3, 0.15, -1.8),
    box(R.x0 - 0.15, cz, 0.15, hz, -1.8), box(R.x1 + 0.15, cz, 0.15, hz, -1.8),
    ...SECRET_STEPS.map((s) => box(s.x, hcz, 0.3, hhz, s.top)),
    // Pelataran di ujung atas tangga (setinggi dasar kolam) supaya pemain bisa naik kembali ke kolam.
    box(H.x1 + 0.3, hcz, 0.3, hhz, POOL_FLOOR),
    hole(box(hcx, H.z0 - 0.1, hhx, 0.1, 0)), hole(box(hcx, H.z1 + 0.1, hhx, 0.1, 0)), hole(box(H.x0 - 0.1, hcz, 0.1, hhz, 0)),
    ...SECRET_ITEMS.map((i) => circle(i.x, i.z, 0.4, SECRET_FLOOR + 0.9)),
  ];
})();

/** Bibir kolam (bisa dinaiki), tangga masuk, dan menara perosotan beserta tangga dan pagarnya. */
const POOL_COLLIDERS: readonly Collider[] = [
  ...[-1, 1].flatMap((s) => [
    box(POOL.x, POOL.z + s * (POOL.hz + 0.3), POOL.hx + 0.6, 0.3, RIM_TOP),
    box(POOL.x + s * (POOL.hx + 0.3), POOL.z, 0.3, POOL.hz, RIM_TOP),
  ]),
  ...POOL_STEPS.map((p) => box(p.x, p.z, p.hx, p.hz, p.top)),
  ...SECRET_COLLIDERS,
  ...SLIDE_STEPS.map((p) => box(p.x, p.z, p.hx, p.hz, p.top)),
  box(SLIDE.tower.x, SLIDE.tower.z, SLIDE.tower.half, SLIDE.tower.half, SLIDE.tower.top),
  // Pagar menara: utara dan timur (sisi barat terbuka untuk tangga), dan dua sisi pintu luncuran di selatan.
  { ...box(SLIDE.tower.x + SLIDE.tower.half - 0.05, SLIDE.tower.z, 0.05, SLIDE.tower.half, SLIDE.tower.top + 1.1), seeThrough: true },
  { ...box(SLIDE.tower.x, SLIDE.tower.z + SLIDE.tower.half - 0.05, SLIDE.tower.half, 0.05, SLIDE.tower.top + 1.1), seeThrough: true },
  ...[-1, 1].map((s) => ({ ...box(SLIDE.tower.x + s * 0.95, SLIDE.tower.z - SLIDE.tower.half + 0.05, 0.35, 0.05, SLIDE.tower.top + 1.1), seeThrough: true })),
];

/** Atap/langit-langit bangunan: kamera yang naik dari dalam ruangan berhenti di bawahnya. */
export { CEILINGS } from './buildings.ts';

export const COLLIDERS: readonly Collider[] = [
  // Pagar dan tiang dua gerbang.
  ...[-1, 1].flatMap((s) => [
    box(s * 20.5, -34, 14.8, 0.35, 2.3), box(s * 5.15, -34, 0.6, 0.6, 7),
    box(s * 9.2, 6, 4.4, 0.3, 1.3), box(s * 4.25, 6, 0.6, 0.6, 6),
  ]),
  // Masjid: teras bisa dinaiki, gedung dan menara tidak bisa ditembus.
  box(0, 41, 15, 9.5, 0.5),
  // Badan masjid, asrama, dan kantin berongga: dindingnya ada di BUILDING_COLLIDERS.
  ...BUILDING_COLLIDERS, ...BUILDING_CIRCLES.map((c) => circle(c.x, c.z, c.r, c.top)),
  ...[-14, 14].map((x) => circle(x, 36, 1.1, 16)),
  ...CAMPUS_TREES.map(([x, z]) => circle(x, z, 0.35, 4)),
  // Kantin: bangunan, meja saji, dan tiang atap.
  box(CANTEEN.x - 0.4, CANTEEN.z - 1, 0.35, 2.6, 1.1),
  ...[-4.6, 4.6].map((dz) => circle(CANTEEN.x + 2.2, CANTEEN.z + dz, 0.2, 3.2)),
  // Gawang.
  ...[-1, 1].flatMap((s) => [-2.4, 2.4].map((dx) => circle(FIELD.x + dx, FIELD.z + s * (FIELD.hz - 1), 0.12, 2.2))),
  ...POOL_COLLIDERS,
  ...BENCHES.map(([x, z]) => box(x, z, 1, 0.3, 0.48)),
  circle(GARDEN.x, GARDEN.z, 2.2, 0.55),
  ...ARENA_WALLS,
  // Parkour utama: pijakan bertingkat.
  ...platformBoxes(), npcBox(),
  // Papan Juara: dua tiang dan alas rendah (alasnya bisa dinaiki).
  ...[-1, 1].map((s) => circle(BOARD.x + s * (BOARD.halfWidth + 0.5), BOARD.z, 0.4, 8)),
  box(BOARD.x, BOARD.z, BOARD.halfWidth + 1.2, 1.5, 0.18),
  // Mading: dua tiang dan alas rendah.
  ...[-1, 1].map((s) => circle(MADING.x + s * (MADING.halfWidth + 0.1), MADING.z + 0.05, 0.14, 6)),
  box(MADING.x, MADING.z, MADING.halfWidth + 0.7, 0.7, 0.16),
  // Meja dan dua kursi tiap arena.
  ...ARENAS.flatMap((a) => [box(a.x, a.z, 0.5, 0.45, 0.78), ...[0, 1].map((seat) => box(chair(a.id, seat).x, a.z, 0.28, 0.28, CHAIR_TOP))]),
];

const ZONES: readonly Zone[] = [
  ...ARENAS.map((a) => ({ name: `Arena ${a.id}`, x: a.x, z: a.z, hx: ARENA_HX, hz: ARENA_HZ })),
  { name: 'Kawasan Arena Tahfidz', x: 0, z: 97, hx: 52, hz: 37 },
  { name: 'Parkour Utama', x: -42, z: 18, hx: 16, hz: 12 },
  { name: 'Mading', x: MADING.x, z: MADING.z, hx: MADING.halfWidth + 3, hz: 5 },
  { name: 'Papan Juara', x: BOARD.x, z: BOARD.z, hx: BOARD.halfWidth + 3, hz: 5 },
  { name: 'Masjid', x: 0, z: 41, hx: 16, hz: 12 },
  { name: 'Kantin', x: CANTEEN.x + 1, z: CANTEEN.z, hx: 10, hz: 9 },
  { name: 'Lapangan', x: FIELD.x, z: FIELD.z, hx: FIELD.hx + 2, hz: FIELD.hz + 2 },
  { name: 'Kolam', x: POOL.x, z: POOL.z, hx: POOL.hx + 5, hz: POOL.hz + 5 },
  { name: 'Taman', x: GARDEN.x, z: GARDEN.z, hx: GARDEN.hx + 2, hz: GARDEN.hz + 2 },
  { name: 'Asrama Timur', x: 21, z: -2, hx: 10, hz: 26 },
  { name: 'Asrama Barat', x: -21, z: 3, hx: 10, hz: 24 },
  { name: 'Halaman Depan', x: 0, z: -14, hx: 12, hz: 20 },
  { name: 'Halaman Masjid', x: 0, z: 19, hx: 12, hz: 13 },
  { name: 'Gerbang Pesantren', x: 0, z: -39, hx: 12, hz: 5 },
];

export function zoneAt(x: number, z: number): string {
  return ZONES.find((a) => Math.abs(x - a.x) <= a.hx && Math.abs(z - a.z) <= a.hz)?.name ?? 'Kompleks Pesantren';
}
