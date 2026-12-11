// Membuat bank soal "sambung ayat" dari berkas resmi Tanzil yang DIUNDUH SENDIRI oleh pemilik proyek.
// Tidak ada teks Al-Qur'an di dalam kode ini. Teks hanya dipotong pada batas kata, tidak diubah.
import { normalizeArabic } from '../apps/client/src/arena/arabic.ts';

/** Jumlah ayat (riwayat Hafs) surah 58–114: dipakai untuk memastikan berkas lengkap. */
export const AYAH_COUNTS: readonly number[] = [
  22, 24, 13, 14, 11, 11, 18, 12, 12, // 58–66 (juz 28)
  30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, // 67–77 (juz 29)
  40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6, // 78–114
];
export const FIRST_SURAH = 58;

export const SURAH_NAMES: readonly string[] = [
  'Al-Mujadilah', 'Al-Hasyr', 'Al-Mumtahanah', 'As-Saff', 'Al-Jumu\'ah', 'Al-Munafiqun', 'At-Tagabun', 'At-Talaq', 'At-Tahrim',
  'Al-Mulk', 'Al-Qalam', 'Al-Haqqah', 'Al-Ma\'arij', 'Nuh', 'Al-Jinn', 'Al-Muzzammil', 'Al-Muddassir', 'Al-Qiyamah', 'Al-Insan', 'Al-Mursalat',
  'An-Naba\'', 'An-Nazi\'at', '\'Abasa', 'At-Takwir', 'Al-Infitar', 'Al-Mutaffifin', 'Al-Insyiqaq', 'Al-Buruj', 'At-Tariq', 'Al-A\'la',
  'Al-Gasyiyah', 'Al-Fajr', 'Al-Balad', 'Asy-Syams', 'Al-Lail', 'Ad-Duha', 'Asy-Syarh', 'At-Tin', 'Al-\'Alaq', 'Al-Qadr', 'Al-Bayyinah',
  'Az-Zalzalah', 'Al-\'Adiyat', 'Al-Qari\'ah', 'At-Takasur', 'Al-\'Asr', 'Al-Humazah', 'Al-Fil', 'Quraisy', 'Al-Ma\'un', 'Al-Kausar',
  'Al-Kafirun', 'An-Nasr', 'Al-Lahab', 'Al-Ikhlas', 'Al-Falaq', 'An-Nas',
];

export const juzOf = (surah: number): 28 | 29 | 30 => (surah <= 66 ? 28 : surah <= 77 ? 29 : 30);

export interface Question {
  juz: 28 | 29 | 30; surah: number; surahName: string; ayah: number;
  prompt: string; answer: string; answerPlain: string;
}
export interface ImportResult { questions: Question[]; version: string; mismatched: string[]; ambiguous: number; ayahs: number; }

/** Format unduhan Tanzil "Text (with aya numbers)": surah|ayat|teks. Baris # adalah keterangan. */
export function parseTanzil(text: string, label: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [i, raw] of text.replace(/^﻿/, '').split('\n').entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(\d{1,3})\|(\d{1,3})\|(.+)$/.exec(line);
    if (!m) throw new Error(`${label}, baris ${i + 1}: bukan format "surah|ayat|teks". Unduh dengan pilihan "Text (with aya numbers)".`);
    out.set(`${Number(m[1])}:${Number(m[2])}`, m[3]!.trim());
  }
  const missing: string[] = [];
  AYAH_COUNTS.forEach((count, i) => {
    const s = FIRST_SURAH + i;
    for (let a = 1; a <= count; a++) if (!out.has(`${s}:${a}`)) missing.push(`${s}:${a}`);
    if (out.has(`${s}:${count + 1}`)) throw new Error(`${label}: surah ${s} punya lebih dari ${count} ayat. Berkas tidak sesuai.`);
  });
  if (missing.length) throw new Error(`${label}: ${missing.length} ayat juz 28–30 tidak ada (contoh: ${missing.slice(0, 3).join(', ')}).`);
  return out;
}

/** Memecah menjadi kata. Tanda waqaf yang berdiri sendiri tetap menempel pada kata sebelumnya. */
function words(text: string): string[] {
  const out: string[] = [];
  for (const token of text.split(/\s+/).filter(Boolean)) {
    if (!normalizeArabic(token) && out.length) out[out.length - 1] += ` ${token}`;
    else out.push(token);
  }
  return out;
}

const MIN_WORDS = 6, MAX_WORDS = 30;

export function buildQuestions(displayText: string, plainText: string): ImportResult {
  const display = parseTanzil(displayText, 'Berkas berharakat'), plain = parseTanzil(plainText, 'Berkas tanpa harakat');
  const version = /Tanzil Quran Text \(([^)]*)\)/i.exec(displayText)?.[1] ?? 'versi tidak tercantum';
  if (!/[ً-ْ]/.test([...display.values()].slice(0, 50).join(''))) {
    throw new Error('Berkas pertama tidak berharakat. Urutan argumen: berkas "Simple" lalu berkas "Simple Clean".');
  }
  if (/[ً-ْ]/.test([...plain.values()].join(''))) throw new Error('Berkas kedua masih berharakat. Unduh jenis "Simple (Clean)".');
  // Semua ayat (juga di luar juz 28–30 bila ada) dipakai untuk mendeteksi potongan yang ambigu.
  const corpus = [...plain].map(([key, text]) => ({ key, text: ` ${normalizeArabic(text)} ` }));
  const questions: Question[] = [], mismatched: string[] = [];
  let ambiguous = 0, ayahs = 0;
  AYAH_COUNTS.forEach((count, i) => {
    const surah = FIRST_SURAH + i;
    // Ayat 1 dilewati: pada unduhan Tanzil, basmalah menempel di awalnya.
    for (let ayah = 2; ayah <= count; ayah++) {
      ayahs++;
      const key = `${surah}:${ayah}`;
      const shown = words(display.get(key)!), typed = words(plain.get(key)!);
      // Kedua berkas harus sepakat kata demi kata. Bila tidak, ayat itu tidak dipakai.
      if (shown.length !== typed.length || shown.some((w, k) => normalizeArabic(w) !== normalizeArabic(typed[k]!))) { mismatched.push(key); continue; }
      const n = shown.length;
      if (n < MIN_WORDS || n > MAX_WORDS) continue;
      const cut = n - Math.max(3, Math.min(7, Math.floor(n / 2)));
      const stem = ` ${normalizeArabic(typed.slice(0, cut).join(' '))} `;
      const rest = normalizeArabic(typed.slice(cut).join(' '));
      // Ambigu: potongan yang sama muncul di tempat lain dengan lanjutan berbeda.
      const clash = corpus.some((c) => {
        for (let at = c.text.indexOf(stem); at >= 0; at = c.text.indexOf(stem, at + 1)) {
          if (!c.text.slice(at + stem.length).startsWith(`${rest} `)) return true;
        }
        return false;
      });
      if (clash) { ambiguous++; continue; }
      questions.push({
        juz: juzOf(surah), surah, surahName: SURAH_NAMES[i]!, ayah,
        prompt: shown.slice(0, cut).join(' '), answer: shown.slice(cut).join(' '), answerPlain: typed.slice(cut).join(' '),
      });
    }
  });
  if (mismatched.length > ayahs * 0.05) {
    throw new Error(`${mismatched.length} dari ${ayahs} ayat berbeda antar kedua berkas. Pastikan jenisnya "Simple" dan "Simple (Clean)" dengan pilihan yang sama.`);
  }
  for (const juz of [28, 29, 30]) {
    if (questions.filter((q) => q.juz === juz).length < 10) throw new Error(`Soal juz ${juz} terlalu sedikit. Periksa berkasnya.`);
  }
  return { questions, version, mismatched, ambiguous, ayahs };
}

function quote(value: string): string {
  let tag = 'q';
  while (value.includes(`$${tag}$`)) tag += 'q';
  return `$${tag}$${value}$${tag}$`;
}

export function toSql(result: ImportResult): string {
  const rows = result.questions.map((q) => `(${[
    q.juz, q.surah, quote(q.surahName), q.ayah, quote(q.prompt), quote(q.answer), quote(q.answerPlain),
    quote('Tanzil Project (tanzil.net)'), quote(result.version), quote(`QS ${q.surah}:${q.ayah}`),
  ].join(', ')})`);
  return `-- Bank soal MAHKOTA TAHFIDZ, dibuat otomatis oleh tools/import-questions.ts. Jangan diedit dengan tangan.
-- Teks Al-Qur'an: Tanzil Project, https://tanzil.net (${result.version.replace(/\s+/g, ' ')}).
-- Teks disalin apa adanya dan hanya dipotong pada batas kata. Mengubah teks tidak diizinkan.
-- Jalankan di SQL Editor SETELAH migration 005. Aman dijalankan ulang.
begin;
insert into private.question_bank
  (juz, surah_number, surah_name, ayah_number, prompt_text, answer_text, answer_plain, source_name, source_version, source_ref)
values
${rows.join(',\n')}
on conflict (surah_number, ayah_number, prompt_text) do update set
  answer_text = excluded.answer_text, answer_plain = excluded.answer_plain, surah_name = excluded.surah_name,
  source_name = excluded.source_name, source_version = excluded.source_version, source_ref = excluded.source_ref, is_active = true;
commit;
select juz, count(*) as jumlah_soal from private.question_bank where is_active and answer_plain is not null group by juz order by juz;
`;
}
