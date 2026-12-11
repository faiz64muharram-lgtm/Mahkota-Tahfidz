// Rangka papan mading: alas, dua tiang, papan gabus, atap kecil. Foto digambar antarmuka di atas papan.
import { block, piece, type Piece } from '../cinematic/models.ts';
import { tube } from '../studio/geometry.ts';
import { MADING } from './mading.ts';

const WOOD = '#7a4f30', CORK = '#b98a55', CREAM = '#efe3c8', GREEN = '#1f7058', GOLD = '#d2ac5a';

export function madingPieces(): Piece[] {
  const { x, z, halfWidth: w } = MADING;
  const out: Piece[] = [
    piece(block(x, 0, 0.16, z, w + 0.7, 0.7, 20), '#b6a889'),
    piece(block(x, 0.9, 5.2, z + 0.08, w + 0.12, 0.09, 16), WOOD, 'leather'),
    piece(block(x, 1.0, 5.1, z, w, 0.07, 16), CORK),
    // Atap miring dua lapis.
    piece(block(x, 5.2, 5.45, z - 0.1, w + 0.45, 0.5, 16), GREEN, 'leather'),
    piece(block(x, 5.45, 5.55, z - 0.1, w + 0.25, 0.4, 16), GOLD, 'gold'),
  ];
  for (const s of [-1, 1]) out.push(piece(tube([[x + s * (w + 0.1), 0.16, z + 0.05, 0.12], [x + s * (w + 0.1), 5.25, z + 0.05, 0.1]], 10), CREAM));
  return out;
}
