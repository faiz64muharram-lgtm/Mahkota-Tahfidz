// Bangunan yang bisa dimasuki: masjid, empat asrama, dan kantin. Data murni (kotak berwarna) agar dipakai
// peta (tabrakan), kamera (langit-langit), dan model (gambar) dari satu sumber. Satuan meter.
import { dormDoorZ } from '../cinematic/models.ts';
import type { Box } from './map.ts';

export interface Part {
  x: number; z: number; hx: number; hz: number; y0: number; y1: number;
  color: string; surface?: 'cloth' | 'leather' | 'gold' | 'gloss';
  /** Menghalangi pemain (tabrakan). Tinggi halangan = y1. */
  solid: boolean;
  /** false = hanya tabrakan (tak digambar). */
  visible: boolean;
  /** Lantai papan: hanya jadi pijakan; tidak menahan pemain yang berjalan di bawahnya. */
  floor?: boolean;
}
/** levels: jumlah lantai bila gedung bertingkat (kamera boleh masuk ke lantai tempat pemain berada). */
export interface Ceiling { x: number; z: number; hx: number; hz: number; y0: number; y1: number; levels?: number; }
export interface Building { id: string; name: string; parts: Part[]; ceiling: Ceiling; /** titik pintu (untuk uji) */ door: { x: number; z: number }; }

const WALL = '#f3ead7', WOOD = '#7a4f30', DARK_WOOD = '#5a3a22', CREAM = '#efe3c8';
const part = (x: number, z: number, hx: number, hz: number, y0: number, y1: number, color: string,
  o: { solid?: boolean; visible?: boolean; surface?: Part['surface'] } = {}): Part =>
  ({ x, z, hx, hz, y0, y1, color, solid: o.solid ?? false, visible: o.visible ?? true, ...(o.surface ? { surface: o.surface } : {}) });

interface Door { side: '-z' | '+z' | '-x' | '+x'; at: number; half: number; top: number; }
/** Empat dinding setebal t dengan satu pintu (celah + ambang atas). Semua dinding menghalangi pemain. */
function walls(cx: number, cz: number, hx: number, hz: number, y0: number, y1: number, t: number, door: Door, color: string, trim?: string): Part[] {
  const out: Part[] = [];
  const wall = (x: number, z: number, wx: number, wz: number) => out.push(part(x, z, wx, wz, y0, y1, color, { solid: true }));
  // Sisi sepanjang x (z = cz -/+ hz) lalu sisi sepanjang z (x = cx -/+ hx).
  const alongX = (side: -1 | 1) => {
    const z = cz + side * (hz - t / 2), on = door.side === (side < 0 ? '-z' : '+z');
    if (!on) return wall(cx, z, hx, t / 2);
    const a = door.at - door.half, b = door.at + door.half;
    wall((cx - hx + a) / 2, z, (a - (cx - hx)) / 2, t / 2);
    wall((b + cx + hx) / 2, z, (cx + hx - b) / 2, t / 2);
    out.push(part(door.at, z, door.half, t / 2, door.top, y1, color));
    if (trim) out.push(part(door.at, z + side * -0.02, door.half + 0.12, t / 2 + 0.03, door.top - 0.12, door.top, trim, { surface: 'gold' }));
  };
  const alongZ = (side: -1 | 1) => {
    const x = cx + side * (hx - t / 2), z0 = cz - hz + t, z1 = cz + hz - t, on = door.side === (side < 0 ? '-x' : '+x');
    if (!on) return wall(x, (z0 + z1) / 2, t / 2, (z1 - z0) / 2);
    const a = door.at - door.half, b = door.at + door.half;
    wall(x, (z0 + a) / 2, t / 2, (a - z0) / 2);
    wall(x, (b + z1) / 2, t / 2, (z1 - b) / 2);
    out.push(part(x, door.at, t / 2, door.half, door.top, y1, color));
    if (trim) out.push(part(x + side * -0.02, door.at, t / 2 + 0.03, door.half + 0.12, door.top - 0.12, door.top, trim, { surface: 'gold' }));
  };
  alongX(-1); alongX(1); alongZ(-1); alongZ(1);
  return out;
}

// ---------------------------------------------------------------- Masjid
const MOSQUE = { cx: 0, cz: 41.5, hx: 11, hz: 6.5, floor: 0.5, top: 6.6 };
function mosque(): Building {
  const { cx, cz, hx, hz, floor: f, top } = MOSQUE;
  const parts: Part[] = walls(cx, cz, hx, hz, f, top, 0.5, { side: '-z', at: 0, half: 1.55, top: 4.5 }, WALL, '#d2ac5a');
  // Karpet salat dengan garis saf.
  parts.push(part(0, 41.6, 9.6, 5.6, f, f + 0.015, '#1f5a46'), part(0, 41.6, 9.75, 5.75, f, f + 0.01, '#d2ac5a', { surface: 'gold' }));
  for (let i = 0; i < 8; i++) parts.push(part(0, 37.4 + i * 1.15, 9.3, 0.035, f + 0.015, f + 0.03, CREAM));
  // Mimbar di kanan mihrab: tiga anak tangga bisa dinaiki, lalu panggung kecil dengan sandaran.
  for (let i = 0; i < 3; i++) parts.push(part(6.6, 45.225 + i * 0.55, 0.6, 0.275, f, f + 0.4 * (i + 1), WOOD, { solid: true, surface: 'leather' }));
  parts.push(part(6.6, 47.05, 0.6, 0.45, f, f + 1.6, DARK_WOOD, { solid: true, surface: 'leather' }),
    part(6.6, 47.44, 0.6, 0.05, f + 1.6, f + 2.9, WOOD, { surface: 'leather' }),
    ...[-1, 1].map((s) => part(6.6 + s * 0.58, 46.7, 0.04, 0.75, f + 0.4, f + 1.9, DARK_WOOD, { surface: 'leather' })),
    part(6.6, 46.9, 0.7, 0.6, f + 2.9, f + 3.05, '#1f7058', { surface: 'leather' }));
  // Lemari mushaf di sepanjang dinding barat dan timur, dengan rak buku.
  for (const s of [-1, 1]) for (const z of [38.4, 41.6, 44.8]) {
    parts.push(part(s * 10.1, z, 0.4, 1.2, f, f + 2.6, WOOD, { solid: true, surface: 'leather' }));
    for (let r = 0; r < 4; r++) parts.push(part(s * 9.78, z, 0.04, 1.1, f + 0.35 + r * 0.6, f + 0.4 + r * 0.6, DARK_WOOD, { surface: 'leather' }));
  }
  // Rak sandal di kiri-kanan pintu.
  for (const s of [-1, 1]) parts.push(part(s * 5.2, 35.95, 1.4, 0.3, f, f + 0.6, WOOD, { solid: true, surface: 'leather' }));
  // Dua jam dinding dan papan jadwal salat dipasang oleh model (hiasan).
  return { id: 'masjid', name: 'Masjid', parts, ceiling: { x: cx, z: cz, hx, hz, y0: top, y1: 7.1 }, door: { x: 0, z: cz - hz } };
}
/** Tiang dalam masjid (bulat): dipakai peta untuk tabrakan dan model untuk gambar. */
export const MOSQUE_COLUMNS: readonly { x: number; z: number; r: number; top: number }[] =
  [-5.2, 5.2].flatMap((x) => [39.2, 44.0].map((z) => ({ x, z, r: 0.5, top: MOSQUE.top })));
export const MOSQUE_INFO = MOSQUE;

// ---------------------------------------------------------------- Asrama
export const DORMS: readonly { id: string; x: number; z: number; length: number; floors: number }[] = [
  { id: 'asrama-timur-1', x: 22, z: -14, length: 17, floors: 3 },
  { id: 'asrama-barat-1', x: -22, z: -10, length: 19, floors: 2 },
  { id: 'asrama-timur-2', x: 24, z: 14, length: 13, floors: 2 },
  { id: 'asrama-barat-2', x: -24, z: 17, length: 15, floors: 3 },
];
const BLANKETS = ['#2f6b55', '#35667d', '#8d4f36', '#71683f'];
/** Tinggi satu lantai asrama (m). */
export const DORM_FLOOR_H = 2.7;
/** Tangga asrama: satu lengkung di ujung +z, lebar 1,3 m, 6 anak tangga setinggi 0,45 m (di bawah STEP_HEIGHT). */
export const DORM_STAIR = { width: 1.3, steps: 6, rise: 0.45, tread: 0.5, run: 3.0 };
/** Lokasi tangga satu asrama: A (lantai 1 → 2) dan B (lantai 2 → 3), ujung dinding zE. */
export function dormStairs(d: { x: number; z: number; length: number }) {
  const face = d.x > 0 ? -1 : 1;
  return { zE: d.z + d.length / 2 - 0.3, ax: d.x + face * 1.75, bx: d.x - face * 0.35 };
}
function dorm(d: (typeof DORMS)[number], index: number): Building {
  const { x, z, length: L } = d, h = d.floors * DORM_FLOOR_H, face = x > 0 ? -1 : 1, doorZ = z + dormDoorZ(L);
  const doorX = x + face * 3.6;
  const { zE, ax, bx: sbx } = dormStairs(d);
  const sw = DORM_STAIR.width / 2, run = DORM_STAIR.run;
  const parts: Part[] = walls(x, z, 3.6, L / 2, 0, h, 0.3, { side: face < 0 ? '-x' : '+x', at: doorZ, half: 0.95, top: 2.4 }, '#f0e6d2', '#d2ac5a');
  const bx = x - face * 2.25, dx0 = x + face * 2.9;
  for (let f = 0; f < d.floors; f++) {
    const yb = f * DORM_FLOOR_H;
    const P = (px: number, pz: number, hx: number, hz: number, y0: number, y1: number, color: string, o: Parameters<typeof part>[7] = {}) => part(px, pz, hx, hz, yb + y0, yb + y1, color, o);
    if (f === 0) parts.push(part(x, z, 3.3, L / 2 - 0.3, 0, 0.012, '#d8cdb5'));
    else {
      // Lantai papan di lantai atas, berlubang di atas tangga (lubang A untuk lantai 2, lubang B untuk lantai 3).
      const hole = f === 1 ? ax : sbx, z0 = zE - run, x0 = x - 3.3, x1 = x + 3.3, zs = z - L / 2 + 0.3;
      const slab = (xa: number, xb: number, za: number, zb: number) => parts.push({ ...part((xa + xb) / 2, (za + zb) / 2, (xb - xa) / 2, (zb - za) / 2, yb - 0.14, yb, '#b98f5d', { solid: true, surface: 'leather' }), floor: true });
      slab(x0, x1, zs, z0); slab(x0, hole - sw, z0, zE); slab(hole + sw, x1, z0, zE);
    }
    parts.push(P(x, z, 0.75, L / 2 - 1.4, 0.012, 0.02, '#7b3b3b'), P(x, z, 0.62, L / 2 - 1.55, 0.02, 0.026, '#d2ac5a', { surface: 'gold' }));
    // Ranjang susun di dinding luar, kepala ke dinding.
    for (let k = 0, dz = -L / 2 + 1.5; dz <= L / 2 - 1.5; k++, dz += 2.0) {
      const c = BLANKETS[(k + index + f) % 4]!;
      parts.push(P(bx, z + dz, 1.05, 0.5, 0, 1.75, WOOD, { solid: true, visible: false }));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(P(bx + sx * 1.0, z + dz + sz * 0.46, 0.04, 0.04, 0, 1.75, DARK_WOOD, { surface: 'leather' }));
      for (const [y, tone] of [[0.45, c], [1.15, BLANKETS[(k + index + f + 2) % 4]!]] as const) {
        parts.push(P(bx, z + dz, 1.0, 0.46, y, y + 0.1, '#e9e2cf'), P(bx + face * 0.15, z + dz, 0.72, 0.47, y + 0.1, y + 0.16, tone), P(bx - face * 0.82, z + dz, 0.17, 0.3, y + 0.1, y + 0.2, '#fbf7ee'));
      }
      parts.push(P(bx + face * 1.0, z + dz + 0.3, 0.03, 0.04, 0.45, 1.3, DARK_WOOD, { surface: 'leather' })); // tiang tangga
    }
    // Lemari pakaian di ujung ruangan (ujung +z dipakai tangga bila asrama bertingkat).
    for (const e of d.floors > 1 ? [-1] : [-1, 1]) for (const dx of [-1.9, -0.95, 0.95, 1.9]) {
      const lz = z + e * (L / 2 - 0.62);
      parts.push(P(x + dx, lz, 0.42, 0.3, 0, 2.0, '#8a6a46', { solid: true, surface: 'leather' }),
        P(x + dx, lz - e * 0.3, 0.38, 0.01, 0.1, 1.9, DARK_WOOD, { surface: 'leather' }));
    }
    // Meja belajar + kursi di dinding pintu, menyisakan jalan di depan pintu (lantai dasar).
    for (let dz = -L / 2 + 2.4; dz <= L / 2 - 2.4; dz += 4.4) {
      if (f === 0 && Math.abs(z + dz - doorZ) < 2.2) continue;
      parts.push(P(dx0, z + dz, 0.4, 0.7, 0, 0.75, WOOD, { solid: true, visible: false }),
        P(dx0, z + dz, 0.42, 0.72, 0.7, 0.75, '#9a6b3f', { surface: 'leather' }),
        P(dx0, z + dz - 0.62, 0.38, 0.04, 0, 0.7, DARK_WOOD, { surface: 'leather' }), P(dx0, z + dz + 0.62, 0.38, 0.04, 0, 0.7, DARK_WOOD, { surface: 'leather' }),
        P(dx0 + face * 0.1, z + dz, 0.12, 0.2, 0.75, 0.8, '#e9e2cf'), P(dx0 - face * 0.2, z + dz - 0.3, 0.1, 0.12, 0.75, 0.86, '#294c5c'),
        P(dx0 - face * 0.85, z + dz, 0.22, 0.22, 0, 0.45, WOOD, { solid: true, surface: 'leather' }),
        P(dx0 - face * 1.05, z + dz, 0.03, 0.22, 0.45, 0.95, WOOD, { surface: 'leather' }));
    }
  }
  // Tangga: lengkung A dari lantai dasar naik ke arah +z; lengkung B dari lantai 2 naik ke arah -z (putar balik).
  for (let i = 0; i < DORM_STAIR.steps; i++) {
    const top = DORM_STAIR.rise * (i + 1), tone = i % 2 ? '#a77a4c' : '#8a5a36';
    parts.push(part(ax, zE - run + DORM_STAIR.tread * (i + 0.5), sw, DORM_STAIR.tread / 2, 0, top, tone, { solid: true, surface: 'leather' }));
    if (d.floors >= 3) parts.push(part(sbx, zE - DORM_STAIR.tread * (i + 0.5), sw, DORM_STAIR.tread / 2, DORM_FLOOR_H, DORM_FLOOR_H + top, tone, { solid: true, surface: 'leather' }));
  }
  // Rak sepatu dan dispenser dekat pintu.
  parts.push(part(doorX - face * 0.5, doorZ + 1.5, 0.3, 0.6, 0, 0.5, WOOD, { solid: true, surface: 'leather' }),
    part(doorX - face * 0.45, doorZ - 1.5, 0.22, 0.22, 0, 0.95, '#cfd6de', { solid: true }), part(doorX - face * 0.45, doorZ - 1.5, 0.15, 0.15, 0.95, 1.3, '#3d93b0', { surface: 'gloss' }));
  return { id: d.id, name: 'Asrama', parts, ceiling: { x, z, hx: 3.6, hz: L / 2, y0: DORM_FLOOR_H, y1: h, levels: d.floors }, door: { x: doorX, z: doorZ } };
}

// ---------------------------------------------------------------- Kantin
const CANTEEN_POS = { x: -43, z: -2 };
export const CANTEEN_DOOR_DZ = 3.4;
function canteen(): Building {
  const { x: cx0, z: cz0 } = CANTEEN_POS, cx = cx0 - 3, cz = cz0;
  const doorZ = cz0 + CANTEEN_DOOR_DZ;
  const parts: Part[] = walls(cx, cz, 2, 5, 0, 3.2, 0.25, { side: '+x', at: doorZ, half: 0.8, top: 2.3 }, '#f0e6d2', '#d2ac5a');
  parts.push(part(cx, cz, 1.75, 4.75, 0, 0.012, '#cbbf9f'));
  // Dapur: kompor memanjang di dinding barat, kulkas, meja olah, rak piring.
  parts.push(part(cx - 1.4, cz - 0.5, 0.35, 3.0, 0, 0.9, '#c9d1d6', { solid: true, surface: 'gloss' }), part(cx - 1.4, cz - 0.5, 0.36, 3.02, 0.9, 0.95, '#3a3f44', { surface: 'leather' }),
    part(cx - 1.4, cz + 2.3, 0.38, 0.38, 0, 1.85, '#e8ecee', { solid: true, surface: 'gloss' }),
    part(cx + 0.1, cz - 2.0, 0.55, 1.2, 0, 0.9, WOOD, { solid: true, surface: 'leather' }), part(cx + 0.1, cz - 2.0, 0.58, 1.23, 0.9, 0.95, '#d9c7a3'),
    part(cx - 1.55, cz - 4.55, 0.2, 0.9, 1.4, 1.46, WOOD, { surface: 'leather' }), part(cx - 1.55, cz - 4.55, 0.2, 0.9, 1.9, 1.96, WOOD, { surface: 'leather' }));
  // Meja saji di depan (diperpendek agar pintu kantin terbuka) dan meja makan di bawah atap.
  for (const z of [-4.5, -1.8, 0.9]) {
    const tx = cx0 + 1.8, tz = z;
    parts.push(part(tx, tz, 0.5, 0.9, 0, 0.74, WOOD, { solid: true, visible: false }), part(tx, tz, 0.55, 0.95, 0.7, 0.76, '#a8794a', { surface: 'leather' }),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => part(tx + sx * 0.45, tz + sz * 0.82, 0.04, 0.04, 0, 0.7, DARK_WOOD, { surface: 'leather' }))));
    for (const s of [-1, 1]) parts.push(part(tx + s * 0.95, tz, 0.2, 0.85, 0, 0.45, WOOD, { solid: true, surface: 'leather' }));
  }
  return { id: 'kantin', name: 'Kantin', parts, ceiling: { x: cx, z: cz, hx: 2, hz: 5, y0: 3.2, y1: 3.5 }, door: { x: cx + 2, z: doorZ } };
}

export const BUILDINGS: readonly Building[] = [mosque(), ...DORMS.map(dorm), canteen()];
export const CEILINGS: readonly Ceiling[] = BUILDINGS.map((b) => b.ceiling);

/** Tabrakan semua bangunan: dinding dan perabot yang solid. */
export const BUILDING_COLLIDERS: readonly Box[] = [
  ...BUILDINGS.flatMap((b) => b.parts.filter((p) => p.solid).map((p): Box => ({ kind: 'box', x: p.x, z: p.z, hx: p.hx, hz: p.hz, top: p.y1, ...(p.floor ? { bottom: p.y1 } : p.y0 > 0.8 ? { bottom: p.y0 } : {}) }))),
];
export const BUILDING_CIRCLES = MOSQUE_COLUMNS;
