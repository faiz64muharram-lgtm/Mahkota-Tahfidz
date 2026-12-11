// Kolam renang dan perosotan. Data murni: dipakai peta (tabrakan), fisika (air), aksi, dan model.
// Kolam: x -49..-31, z 38..50. Dasar kolam -1,5 m; permukaan air -0,2 m, jadi pemain berenang dengan bahu ke atas.
export const POOL = { x: -40, z: 44, hx: 9, hz: 6 };
export const POOL_FLOOR = -1.5;
export const WATER_Y = -0.2;
/** Tinggi bibir kolam (bisa dinaiki dari lantai). */
export const RIM_TOP = 0.3;
/** Kecepatan pemain di air dibanding di darat. */
export const WATER_SPEED = 0.55;

export const inPool = (x: number, z: number): boolean => Math.abs(x - POOL.x) < POOL.hx && Math.abs(z - POOL.z) < POOL.hz;
/** Pemain sedang di dalam air bila kakinya di bawah permukaan. */
export const inWater = (x: number, y: number, z: number): boolean => inPool(x, z) && y < WATER_Y + 0.1 && y > POOL_FLOOR - 0.35; // di bawah dasar kolam = ruang rahasia (kering)

/** Tangga masuk ke kolam di sisi selatan (di ujung jalan setapak): turun 0 -> -0,5 -> -1,0 -> dasar. */
export const POOL_STEPS: readonly { x: number; z: number; hx: number; hz: number; top: number }[] = [
  { x: POOL.x + 6.5, z: POOL.z - POOL.hz + 0.2, hx: 1.2, hz: 0.2, top: 0.0 },
  { x: POOL.x + 6.5, z: POOL.z - POOL.hz + 0.6, hx: 1.2, hz: 0.2, top: -0.5 },
  { x: POOL.x + 6.5, z: POOL.z - POOL.hz + 1.0, hx: 1.2, hz: 0.2, top: -1.0 },
];

// Menara perosotan di sisi utara kolam; tangga naik dari barat, luncuran ke selatan masuk ke air.
export const SLIDE = {
  tower: { x: -40, z: 55, half: 1.3, top: 3.0 },
  /** Titik awal luncuran di tepi selatan menara. */
  start: { x: -40, z: 53.5 },
  endZ: 44.5,
  /** Lama meluncur (detik). */
  seconds: 2.2,
};
/** Anak tangga menuju menara: lima langkah 0,5 m. */
export const SLIDE_STEPS: readonly { x: number; z: number; hx: number; hz: number; top: number }[] = Array.from({ length: 5 }, (_, i) => ({
  x: SLIDE.tower.x - SLIDE.tower.half - 0.4 - (4 - i) * 0.8, z: SLIDE.tower.z, hx: 0.4, hz: 0.9, top: 0.5 * (i + 1),
}));

/** Posisi di luncuran untuk s dari 0 sampai 1. */
export function slideAt(s: number): { x: number; y: number; z: number } {
  const k = Math.max(0, Math.min(1, s));
  return { x: SLIDE.start.x, y: SLIDE.tower.top - (SLIDE.tower.top - WATER_Y) * Math.pow(k, 1.5), z: SLIDE.start.z + (SLIDE.endZ - SLIDE.start.z) * k };
}
/** Pemain di atas menara, dekat pintu luncuran. */
export const canSlide = (p: { x: number; y: number; z: number }): boolean =>
  p.y >= SLIDE.tower.top - 0.3 && Math.abs(p.x - SLIDE.tower.x) < 1.2 && Math.abs(p.z - SLIDE.tower.z) < SLIDE.tower.half + 0.2;
