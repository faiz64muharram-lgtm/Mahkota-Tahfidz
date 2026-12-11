// Rangka Papan Juara: dua tiang berukir, lengkung emas, alas bertingkat, dan piala. Isi papan digambar sebagai teks oleh antarmuka.
import { block, piece, type Piece } from '../cinematic/models.ts';
import { ellipsoid, tube } from '../studio/geometry.ts';
import { BOARD } from './board.ts';

const CREAM = '#efe3c8', GREEN = '#1f7058', GOLD = '#d2ac5a', WOOD = '#7a4f30';

export function boardPieces(): Piece[] {
  const { x, z, halfWidth: w } = BOARD;
  const out: Piece[] = [
    piece(block(x, 0, 0.18, z, w + 1.2, 1.5, 24), '#b6a889'),
    piece(block(x, 0.18, 0.34, z, w + 0.7, 1.1, 24), CREAM),
    // Papan: bidang gelap dengan bingkai kayu dan hijau; teks dari antarmuka menempel di atasnya.
    piece(block(x, 1.0, 6.5, z + 0.12, w + 0.15, 0.1, 16), WOOD, 'leather'),
    piece(block(x, 1.15, 6.35, z + 0.02, w - 0.05, 0.08, 16), '#0f2f25'),
  ];
  for (const s of [-1, 1]) {
    out.push(
      piece(tube([[x + s * (w + 0.5), 0.34, z, 0.34], [x + s * (w + 0.5), 7.0, z, 0.26]], 12), CREAM),
      piece(ellipsoid([x + s * (w + 0.5), 7.3, z], [0.42, 0.36, 0.42], 12), GREEN, 'leather'),
      piece(ellipsoid([x + s * (w + 0.5), 7.85, z], [0.07, 0.2, 0.07], 8), GOLD, 'gold'));
  }
  // Lengkung emas di atas papan.
  out.push(piece(tube([[x - w - 0.5, 6.7, z - 0.05, 0.1], [x - w * 0.6, 7.5, z - 0.05, 0.1], [x, 7.95, z - 0.05, 0.1], [x + w * 0.6, 7.5, z - 0.05, 0.1], [x + w + 0.5, 6.7, z - 0.05, 0.1]], 8), GOLD, 'gold'));
  // Piala di tengah alas.
  const cx = x, cz = z - 1.1;
  out.push(
    piece(block(cx, 0.34, 0.6, cz, 0.55, 0.55, 14), GREEN, 'leather'),
    piece(tube([[cx, 0.6, cz, 0.12], [cx, 1.05, cz, 0.09]], 10), GOLD, 'gold'),
    piece(ellipsoid([cx, 1.5, cz], [0.38, 0.42, 0.38], 14), GOLD, 'gold'),
    ...[-1, 1].map((s) => piece(tube([[cx + s * 0.36, 1.62, cz, 0.04], [cx + s * 0.58, 1.5, cz, 0.04], [cx + s * 0.5, 1.28, cz, 0.04]], 8), GOLD, 'gold')));
  return out;
}
