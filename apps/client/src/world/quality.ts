// Kualitas gambar adaptif: bila perangkat (biasanya HP) tersendat, resolusi render diturunkan bertahap;
// bila lancar lagi cukup lama, dinaikkan kembali. Fungsi murni agar bisa diuji.
export const QUALITY_SCALES = [1, 0.85, 0.7, 0.55] as const;
const WINDOW = 45;      // jumlah frame per penilaian
const SLOW_MS = 26;     // rata-rata di atas ini → turun
const FAST_MS = 15.5;   // rata-rata di bawah ini selama UP_WINDOWS penilaian berturut-turut → naik
const UP_WINDOWS = 4;

export function createQuality(start = 0) {
  let level = Math.max(0, Math.min(QUALITY_SCALES.length - 1, start));
  let sum = 0, n = 0, fastRuns = 0;
  return {
    scale: () => QUALITY_SCALES[level]!,
    level: () => level,
    /** Dipanggil tiap frame dengan selang waktu (ms). Mengembalikan skala bila berubah, selain itu null. */
    sample(dtMs: number): number | null {
      if (!(dtMs > 0) || dtMs > 250) return null; // tab tertidur / loncatan besar bukan ukuran performa
      sum += dtMs; n++;
      if (n < WINDOW) return null;
      const avg = sum / n; sum = 0; n = 0;
      if (avg > SLOW_MS && level < QUALITY_SCALES.length - 1) { level++; fastRuns = 0; return QUALITY_SCALES[level]!; }
      if (avg < FAST_MS && level > 0) { if (++fastRuns >= UP_WINDOWS) { level--; fastRuns = 0; return QUALITY_SCALES[level]!; } }
      else fastRuns = 0;
      return null;
    },
  };
}
