// Pemilihan pemain yang digambar dan posisi label di layar. Murni, bisa diuji.
import type { Mat4 } from '../studio/math.ts';

export const MAX_VISIBLE = 16;
export const VIEW_RANGE = 55;

export function selectVisible<T extends { x: number; z: number }>(me: { x: number; z: number }, others: T[], max = MAX_VISIBLE, range = VIEW_RANGE): T[] {
  return others.map((a) => ({ a, d: Math.hypot(a.x - me.x, a.z - me.z) }))
    .filter((v) => v.d <= range).sort((p, q) => p.d - q.d).slice(0, max).map((v) => v.a);
}

/** Matriks column-major seperti WebGL. */
export function project(m: Mat4, p: [number, number, number], width: number, height: number): { x: number; y: number } | null {
  const at = (row: number) => m[row]! * p[0] + m[row + 4]! * p[1] + m[row + 8]! * p[2] + m[row + 12]!;
  const w = at(3);
  if (w <= 0.1) return null;
  const x = at(0) / w, y = at(1) / w;
  if (Math.abs(x) > 1.1 || Math.abs(y) > 1.1) return null;
  return { x: (x * 0.5 + 0.5) * width, y: (0.5 - y * 0.5) * height };
}
