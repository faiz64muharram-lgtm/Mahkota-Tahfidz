// Pemakaian: npm run soal -- <berkas Simple> <berkas Simple Clean>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildQuestions, toSql } from './questionImport.ts';

const [displayPath, plainPath] = process.argv.slice(2);
if (!displayPath || !plainPath) {
  console.error('Pemakaian: npm run soal -- <berkas Simple> <berkas Simple Clean>\nCara mengunduhnya: docs/PHASE6.md');
  process.exit(1);
}
try {
  // npm menjalankan skrip dari folder proyek; INIT_CWD adalah folder tempat perintah diketik.
  const base = process.env.INIT_CWD ?? process.cwd();
  const read = (p: string) => readFileSync(resolve(base, p), 'utf8');
  const result = buildQuestions(read(displayPath), read(plainPath));
  const folder = fileURLToPath(new URL('../supabase/local/', import.meta.url));
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}question_bank.sql`, toSql(result));
  const count = (juz: number) => result.questions.filter((q) => q.juz === juz).length;
  console.log(`Selesai: ${result.questions.length} soal (juz 28: ${count(28)}, juz 29: ${count(29)}, juz 30: ${count(30)}).`);
  console.log(`Dilewati: ${result.ambiguous} potongan ambigu, ${result.mismatched.length} ayat yang berbeda antar berkas.`);
  console.log(`Sekarang jalankan isi ${folder}question_bank.sql di SQL Editor Supabase.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
