// Gambar bangunan berongga: dinding, lantai, dan perabot dari kotak (data di buildings.ts) + hiasan.
import { arch, piece, type Piece } from '../cinematic/models.ts';
import { ellipsoid, tube, type Mesh } from '../studio/geometry.ts';
import { BUILDINGS, DORMS, MOSQUE_COLUMNS, MOSQUE_INFO, type Part } from './buildings.ts';

/** Kotak bersisi tajam (24 titik) supaya tiap sisi mendapat bayangan datar. */
export function cuboid(x: number, z: number, hx: number, hz: number, y0: number, y1: number): Mesh {
  const p: number[] = [], idx: number[] = [];
  const face = (a: number[], b: number[], c: number[], d: number[]) => {
    const o = p.length / 3; p.push(...a, ...b, ...c, ...d); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const [x0, x1, z0, z1] = [x - hx, x + hx, z - hz, z + hz];
  face([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);                  // atas
  face([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]);                  // bawah (langit-langit dari bawah)
  face([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);                  // -z
  face([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]);                  // +z
  face([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]);                  // -x
  face([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);                  // +x
  return { positions: p, indices: idx };
}
const fromPart = (q: Part): Piece => piece(cuboid(q.x, q.z, q.hx, q.hz, q.y0, q.y1), q.color, q.surface ?? 'cloth');

function mosqueDecor(): Piece[] {
  const { floor: f, top, cz } = MOSQUE_INFO, out: Piece[] = [];
  // Tiang dengan kepala tiang emas.
  for (const c of MOSQUE_COLUMNS) out.push(
    piece(tube([[c.x, f, c.z, 0.5], [c.x, top - 0.6, c.z, 0.42], [c.x, top, c.z, 0.55]], 14), '#efe3c8'),
    piece(ellipsoid([c.x, top - 0.45, c.z], [0.62, 0.22, 0.62], 12), '#d2ac5a', 'gold'));
  // Mihrab di dinding kiblat (belakang): lengkung emas, ceruk gelap, dan tulisan hias berupa pita emas.
  const back = cz + 6.5 - 0.5 - 0.03;
  out.push(piece(arch(0, f, back, 1.7, 4.4, 0.06), '#d2ac5a', 'gold'), piece(arch(0, f, back - 0.04, 1.4, 4.0, 0.06), '#1d3d4a', 'gloss'),
    piece(cuboid(0, back - 0.1, 1.9, 0.04, f + 4.7, f + 4.85), '#d2ac5a', 'gold'));
  // Jendela lengkung di dinding barat/timur.
  for (const s of [-1, 1]) for (const z of [37.6, 41.6, 45.6]) {
    const place = (m: Mesh) => ({ indices: m.indices, positions: m.positions.flatMap((_, i) => (i % 3 ? [] : [s * 10.47 - s * m.positions[i + 2]!, m.positions[i + 1]!, z + m.positions[i]!])) });
    out.push(piece(place(arch(0, 2.8, 0, 0.7, 2.6, 0.05)), '#d2ac5a', 'gold'), piece(place(arch(0, 2.9, 0, 0.58, 2.4, 0.07)), '#2a5a74', 'gloss'));
  }
  // Rehal (penyangga mushaf) dan mushaf: dua baris di atas karpet.
  for (let r = 0; r < 2; r++) for (let k = -4; k <= 4; k++) {
    const x = k * 2.0, z = 38.2 + r * 3.6;
    out.push(piece(cuboid(x, z, 0.22, 0.17, f + 0.015, f + 0.2), '#8a5a36', 'leather'), piece(cuboid(x, z, 0.17, 0.12, f + 0.2, f + 0.26), k % 2 ? '#1f7058' : '#6c3f86', 'leather'));
  }
  // Buku di lemari: deretan punggung buku berwarna.
  for (const s of [-1, 1]) for (const z of [38.4, 41.6, 44.8]) for (let r = 0; r < 4; r++) for (let b = 0; b < 8; b++) {
    out.push(piece(cuboid(s * 9.76, z - 0.95 + b * 0.27, 0.12, 0.1, f + 0.4 + r * 0.6, f + 0.85 + r * 0.6 - (b % 3) * 0.05), ['#1f7058', '#8d4f36', '#35667d', '#d2ac5a', '#6c3f86'][(b + r) % 5]!, 'leather'));
  }
  // Lampu gantung (kandil) di tengah dan dua jam dinding.
  const chain = tube([[0, top, cz, 0.04], [0, top - 1.5, cz, 0.04]], 6);
  out.push(piece(chain, '#d2ac5a', 'gold'));
  for (const [r, y] of [[1.3, top - 1.7], [0.9, top - 2.2], [0.5, top - 2.6]] as const) {
    out.push(piece(tube([[0, y, cz, r], [0, y - 0.1, cz, r]], 20), '#d2ac5a', 'gold'));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; out.push(piece(ellipsoid([Math.sin(a) * r, y - 0.28, cz + Math.cos(a) * r], [0.1, 0.16, 0.1], 8), '#fff2c4', 'gloss')); }
  }
  for (const s of [-1, 1]) out.push(piece(ellipsoid([s * 3, 4.6, 35.55], [0.5, 0.5, 0.06], 16), '#efe3c8'), piece(ellipsoid([s * 3, 4.6, 35.5], [0.42, 0.42, 0.05], 16), '#fbf7ee'));
  return out;
}

function dormDecor(): Piece[] {
  const out: Piece[] = [];
  for (const d of DORMS) {
    const face = d.x > 0 ? -1 : 1;
    // Lampu langit-langit di sepanjang lorong tengah.
    for (let f = 0; f < d.floors; f++) for (let dz = -d.length / 2 + 2; dz <= d.length / 2 - 4.5; dz += 3.2) out.push(piece(ellipsoid([d.x, f * 2.7 + 2.48, d.z + dz], [0.32, 0.06, 0.32], 10), '#fff2c4', 'gloss'));
    // Papan tulis kecil di dinding ujung.
    for (let f = 0; f < d.floors; f++) out.push(piece(cuboid(d.x, d.z - d.length / 2 + 0.33, 1.0, 0.02, 1.0 + f * 2.7, 1.9 + f * 2.7), '#2b3a34', 'leather'), piece(cuboid(d.x, d.z - d.length / 2 + 0.31, 1.06, 0.015, 0.97 + f * 2.7, 1.93 + f * 2.7), '#8a5a36', 'leather'));
    void face;
  }
  return out;
}

function canteenDecor(): Piece[] {
  const cx = -46, cz = -2, out: Piece[] = [];
  // Panci di atas kompor dan piring di rak.
  for (let i = 0; i < 3; i++) out.push(piece(tube([[cx - 1.4, 0.95, cz - 1.6 + i * 1.1, 0.2], [cx - 1.4, 1.3, cz - 1.6 + i * 1.1, 0.2]], 12), '#c9d1d6', 'gold'));
  for (let i = 0; i < 6; i++) out.push(piece(tube([[cx - 1.55, 1.46, cz - 5.2 + i * 0.3, 0.12], [cx - 1.55, 1.49, cz - 5.2 + i * 0.3, 0.12]], 10), '#f4f4f0', 'gloss'));
  // Lampu dapur.
  out.push(piece(ellipsoid([cx, 3.05, cz], [0.4, 0.07, 0.4], 10), '#fff2c4', 'gloss'));
  // Lauk di meja saji: nampan emas dan perak.
  return out;
}

export function buildingPieces(): Piece[] {
  return [...BUILDINGS.flatMap((b) => b.parts.filter((p) => p.visible).map(fromPart)), ...mosqueDecor(), ...dormDecor(), ...canteenDecor()];
}
