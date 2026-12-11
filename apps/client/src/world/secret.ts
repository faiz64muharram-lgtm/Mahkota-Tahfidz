// Ruang rahasia di bawah kolam renang. Data murni: dipakai fisika (lantai), peta (tabrakan), model, aksi klaim, dan server.
// Pintu masuk: lubang di dasar kolam (tangga turun). Di dalam ada tiga relik; masing-masing bisa diklaim SEKALI per akun
// dan menambah kecepatan lari. Klaim hanya sah lewat server (posisi diperiksa) dan database; client tidak bisa menambah sendiri.
import { POOL_FLOOR } from './pool.ts';
import type { AdminMode } from './adminMode.ts';

/** Ruangan (di bawah dasar kolam) dan lubang tangga di dalamnya. */
export const SECRET_ROOM = { x0: -47, x1: -35, z0: 41.5, z1: 49 };
export const SECRET_HOLE = { x0: -39.6, x1: -36.0, z0: 44.2, z1: 46.0 };
export const SECRET_FLOOR = -4.8;
export const SECRET_CEILING = POOL_FLOOR - 0.2;
/** Di bawah ketinggian ini (kaki), pemain dianggap sudah di ruang bawah, bukan di dasar kolam. */
export const SECRET_LEVEL = -1.9;
/** Tangga turun ke arah barat: 6 anak tangga 0,5 m x 0,6 m, dari -2,0 sampai -4,5. */
export const SECRET_STEPS: readonly { x: number; top: number }[] = Array.from({ length: 6 }, (_, i) => ({ x: SECRET_HOLE.x1 - 0.3 - i * 0.6, top: -2.0 - 0.5 * i }));
/** Tinggi bawah dinding lubang: pemain di ruang bawah lewat di bawahnya, pemain di kolam terhalang. */
export const HOLE_WALL_BOTTOM = -2.2;
export const HOLE_WALL_TOP = -0.5;

const inside = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
export const inSecretHole = (x: number, z: number): boolean => inside(SECRET_HOLE, x, z);
export const inSecretRoomXZ = (x: number, z: number): boolean => inside(SECRET_ROOM, x, z);
/** Pemain sedang di ruang rahasia (bukan di kolam di atasnya). */
export const inSecretRoom = (p: { x: number; y: number; z: number }): boolean => inSecretRoomXZ(p.x, p.z) && p.y < SECRET_LEVEL;

export interface SecretItem { id: string; name: string; blurb: string; x: number; z: number; }
export const SECRET_ITEMS: readonly SecretItem[] = [
  { id: 'sepatu_angin', name: 'Sepatu Angin', blurb: 'Langkahmu lebih ringan.', x: -44.6, z: 43.4 },
  { id: 'jimat_kilat', name: 'Jimat Kilat', blurb: 'Tenaga larimu bertambah.', x: -44.6, z: 45.2 },
  { id: 'mutiara_laut', name: 'Mutiara Laut', blurb: 'Napas panjang untuk berlari.', x: -44.6, z: 47.0 },
];
export const isSecretItem = (id: unknown): id is string => SECRET_ITEMS.some((i) => i.id === id);
/** Tambahan kecepatan lari per relik (10%). */
export const BOOST_PER_ITEM = 0.1;
export const boostFor = (count: number): number => 1 + BOOST_PER_ITEM * Math.max(0, Math.min(SECRET_ITEMS.length, count));
/** Jarak ambil relik (m, bidang datar) dan pemain harus berdiri di ruang bawah. */
export const CLAIM_REACH = 1.7;
export function nearestRelic(p: { x: number; y: number; z: number }): SecretItem | null {
  if (!inSecretRoom(p)) return null;
  let best: SecretItem | null = null, bestD = CLAIM_REACH;
  for (const i of SECRET_ITEMS) { const d = Math.hypot(p.x - i.x, p.z - i.z); if (d < bestD) { best = i; bestD = d; } }
  return best;
}

/** Mode gerak efektif: boost relik hanya berlaku di luar lintasan parkour yang sedang berjalan (agar adil). Mode admin tetap berlaku. */
export function effectiveMode(mode: AdminMode, boost: number, parkourRunning: boolean): AdminMode {
  return boost > 1 && !parkourRunning ? { ...mode, speed: mode.speed * boost } : mode;
}
