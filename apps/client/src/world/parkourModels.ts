// Model parkour utama: pijakan bertingkat, bendera checkpoint, lengkung start dan finish.
import { block, piece, type Piece } from '../cinematic/models.ts';
import { ellipsoid, tube } from '../studio/geometry.ts';
import { COURSES, type Course } from './parkour.ts';

const WOOD = '#8a5a36', CREAM = '#efe3c8', GREEN = '#1f7058', GOLD = '#d2ac5a';

function flag(x: number, y: number, z: number, color: string): Piece[] {
  return [
    piece(tube([[x, y, z, 0.05], [x, y + 2.2, z, 0.04]], 8), CREAM),
    piece(block(x + 0.35, y + 1.55, y + 2.15, z, 0.35, 0.02, 8), color, 'leather'),
  ];
}

const ARCH: Record<string, string> = { beginner: '#4fae7e', intermediate: '#d2ac5a', advanced: '#c0504a' };

function coursePieces(c: Course): Piece[] {
  const { start, platforms } = c;
  const arch = ARCH[c.difficulty] ?? GOLD;
  const out: Piece[] = [
    // Alas awal dan lengkung "START" (warna lengkung menunjukkan tingkat kesulitan).
    piece(block(start.x, -0.1, 0.02, start.z, start.r, start.r, 24), '#b6a889'),
    piece(block(start.x, 0.02, 0.035, start.z, start.r - 0.35, start.r - 0.35, 24), GREEN, 'leather'),
    ...[-1, 1].map((s) => piece(tube([[start.x + s * (start.r - 0.3), 0, start.z + 1.4, 0.12], [start.x + s * (start.r - 0.3), 3.2, start.z + 1.4, 0.1]], 8), CREAM)),
    piece(block(start.x, 3.05, 3.3, start.z + 1.4, start.r - 0.3, 0.1, 12), arch, 'gold'),
  ];
  platforms.forEach((p, i) => {
    const bottom = i === 0 ? 0 : platforms[i - 1]!.top;
    out.push(
      piece(block(p.x, 0, p.top, p.z, p.hx, p.hz, 12), i % 2 ? '#a77a4c' : WOOD, 'leather'),
      piece(block(p.x, p.top - 0.05, p.top, p.z, p.hx, p.hz, 12), i % 2 ? CREAM : '#d9c9a3'),
      // Tiang penyangga sampai tanah supaya terlihat kokoh.
      piece(tube([[p.x, 0, p.z, p.hx * 0.35], [p.x, Math.max(bottom, 0), p.z, p.hx * 0.35]], 8), '#6b4a30'));
  });
  c.checkpointPlatforms.forEach((pi, i) => {
    const p = platforms[pi]!;
    out.push(...flag(p.x + p.hx - 0.2, p.top, p.z - p.hz + 0.2, i % 2 ? '#2f6168' : GREEN));
  });
  // Finish: lengkung dan bola di sisi tepi pijakan terakhir.
  const f = platforms[platforms.length - 1]!;
  out.push(
    ...[-1, 1].map((s) => piece(tube([[f.x + s * (f.hx - 0.3), f.top, f.z - f.hz + 0.4, 0.12], [f.x + s * (f.hx - 0.3), f.top + 3.4, f.z - f.hz + 0.4, 0.1]], 8), CREAM)),
    piece(block(f.x, f.top + 3.3, f.top + 3.6, f.z - f.hz + 0.4, Math.max(0.5, f.hx - 0.3), 0.1, 12), arch, 'gold'),
    piece(ellipsoid([f.x, f.top + 3.95, f.z - f.hz + 0.4], [0.3, 0.3, 0.3], 10), arch, 'gold'));
  return out;
}

export function parkourPieces(): Piece[] {
  return COURSES.flatMap(coursePieces);
}
