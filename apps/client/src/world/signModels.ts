// Bidang tegak tempat gambar papan (mading, papan juara) ditempel. Isinya digambar ke canvas lalu dijadikan tekstur,
// jadi tampil sebagai bagian papan di dunia 3D, bukan jendela di atas layar.
import type { Mesh } from '../studio/geometry.ts';
import { BOARD } from './board.ts';
import { MADING } from './mading.ts';

export type SignId = 'mading' | 'board';
export interface Sign { id: SignId; mesh: Mesh; rect: number[]; /** ukuran canvas (piksel) dengan perbandingan sama dengan papan */ width: number; height: number; }

/** Muka depan papan menghadap -z. Sumbu u dicerminkan (lebar negatif) agar tulisan terbaca dari depan. */
function quad(cx: number, hw: number, y0: number, y1: number, z: number): { mesh: Mesh; rect: number[] } {
  const x0 = cx - hw, x1 = cx + hw;
  return {
    mesh: { positions: [x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], indices: [0, 1, 2, 0, 2, 3] },
    rect: [x1, y0, -(x1 - x0), y1 - y0],
  };
}

export function signs(): Sign[] {
  const m = quad(MADING.x, MADING.halfWidth - 0.05, 1.08, 5.02, MADING.z - 0.075);
  const b = quad(BOARD.x, BOARD.halfWidth - 0.1, 1.22, 6.28, BOARD.z - 0.068);
  return [
    { id: 'mading', ...m, width: 2048, height: Math.round(2048 * (5.02 - 1.08) / (2 * (MADING.halfWidth - 0.05))) },
    { id: 'board', ...b, width: 1792, height: Math.round(1792 * (6.28 - 1.22) / (2 * (BOARD.halfWidth - 0.1))) },
  ];
}
