// Pencocokan jawaban Arab. Hanya untuk MEMBANDINGKAN ketikan; teks yang ditampilkan tidak pernah diubah.

/** Harakat, tanda waqaf/tajwid, alif kecil, dan tatweel. */
const MARKS = /[ؐ-ؚـً-ٰٟۖ-ۭ࣓-ࣿ]/g;
/** Selain huruf Arab (U+0621–U+064A dan alif washal) dan spasi. */
const OTHER = /[^ء-يٱ\s]/g;

/**
 * Kelonggaran yang disengaja: tanpa harakat; أ إ آ ٱ dianggap ا; ى dianggap ي; ة dianggap ه.
 * Huruf lain, termasuk ء ؤ ئ, harus tepat.
 */
export function normalizeArabic(text: string): string {
  return text.normalize('NFC').replace(MARKS, '').replace(OTHER, ' ')
    .replace(/[آأإٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim();
}

/** Spasi diabaikan, karena penulisan seperti "يا أيها" sering diketik tanpa spasi. */
export function answersMatch(typed: string, expected: string): boolean {
  const a = normalizeArabic(typed).replace(/ /g, ''), b = normalizeArabic(expected).replace(/ /g, '');
  return b.length > 0 && a === b;
}
