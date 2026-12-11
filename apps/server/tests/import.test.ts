import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answersMatch, normalizeArabic } from '../../client/src/arena/arabic.ts';
import { AYAH_COUNTS, buildQuestions, parseTanzil, toSql } from '../../../tools/questionImport.ts';
import { fakeCorpus } from './fakeCorpus.ts';

// Contoh huruf lepas untuk menguji aturan pencocokan (bukan kutipan ayat).
test('pencocokan jawaban: harakat, bentuk alif, ya, ta marbuta, dan spasi dilonggarkan', () => {
  assert.equal(normalizeArabic('بَـتَّۚ  ثٌ'), 'بت ث');
  for (const [typed, expected] of [['احد', 'أَحَدٌ'], ['علي', 'عَلَى'], ['رحمه', 'رَحْمَةً'], ['ياباب', 'يا باب'], ['  اب   جد ', 'أب جد']]) {
    assert.ok(answersMatch(typed!, expected!), `${typed} ~ ${expected}`);
  }
});
test('pencocokan jawaban: huruf berbeda, kurang, lebih, atau kosong ditolak', () => {
  for (const [typed, expected] of [['سب', 'صب'], ['اب', 'اب جد'], ['اب جد ه', 'اب جد'], ['', 'اب'], ['abc 123', 'اب'], ['', ''], ['سما', 'سماء'], ['مومن', 'مؤمن']]) {
    assert.equal(answersMatch(typed!, expected!), false, `${typed} !~ ${expected}`);
  }
});

test('jumlah ayat tiap juz sesuai', () => {
  const sum = (a: number, b: number) => AYAH_COUNTS.slice(a - 58, b - 58 + 1).reduce((x, y) => x + y, 0);
  assert.deepEqual([AYAH_COUNTS.length, sum(58, 66), sum(67, 77), sum(78, 114)], [57, 137, 431, 564]);
});

test('importer: soal hanyalah potongan utuh dari berkas, tanpa ayat pertama', () => {
  const files = fakeCorpus();
  const source = parseTanzil(files.display, 'uji');
  const result = buildQuestions(files.display, files.plain);
  assert.ok(result.questions.length > 300);
  assert.equal(result.version, 'UJI BUATAN, bukan Tanzil');
  for (const q of result.questions) {
    assert.equal(`${q.prompt} ${q.answer}`, source.get(`${q.surah}:${q.ayah}`), 'teks tidak boleh berubah');
    assert.ok(q.ayah > 1);
    assert.ok(q.answer.split(' ').length >= 3 && q.answer.split(' ').length <= 7 && q.prompt.split(' ').length >= 3);
    assert.ok(answersMatch(q.answer, q.answerPlain));
  }
  assert.equal(new Set(result.questions.map((q) => `${q.surah}:${q.ayah}`)).size, result.questions.length);
});

test('importer: tanda yang berdiri sendiri menempel pada kata sebelumnya', () => {
  const files = fakeCorpus();
  const marked = files.display.split('\n').map((l) => (l.startsWith('67|') ? l.replace(/ /, ' ۖ ') : l)).join('\n');
  const result = buildQuestions(marked, files.plain);
  assert.equal(result.mismatched.length, 0);
  assert.ok(result.questions.some((q) => q.surah === 67 && q.prompt.includes('ۖ')));
});

test('importer: potongan yang muncul di dua tempat dengan lanjutan berbeda dibuang', () => {
  const same = ['ببببب', 'تتتتت', 'ثثثثث'];
  const files = fakeCorpus((key, words) => key === '78:2' ? [...same, 'جججج', 'حححح', 'خخخخ'] : key === '79:2' ? [...same, 'دددد', 'ذذذذ', 'رررر'] : words);
  const result = buildQuestions(files.display, files.plain);
  assert.ok(!result.questions.some((q) => (q.surah === 78 || q.surah === 79) && q.ayah === 2));
  assert.ok(result.ambiguous >= 2);
});

test('importer: berkas tidak lengkap, salah format, atau tertukar ditolak', () => {
  const files = fakeCorpus();
  const drop = files.display.split('\n').filter((l) => !l.startsWith('90|3|')).join('\n');
  assert.throws(() => buildQuestions(drop, files.plain), /1 ayat juz 28–30 tidak ada/);
  assert.throws(() => buildQuestions('bukan berkas', files.plain), /Text \(with aya numbers\)/);
  assert.throws(() => buildQuestions(files.plain, files.plain), /tidak berharakat/);
  assert.throws(() => buildQuestions(files.display, files.display), /masih berharakat/);
  const other = fakeCorpus((_, w) => [...w].reverse());
  assert.throws(() => buildQuestions(files.display, other.plain), /berbeda antar kedua berkas/);
});

test('importer: SQL memuat sumber dan aman dijalankan ulang', () => {
  const files = fakeCorpus();
  const sql = toSql(buildQuestions(files.display, files.plain));
  assert.match(sql, /Tanzil Project, https:\/\/tanzil\.net/);
  assert.match(sql, /on conflict \(surah_number, ayah_number, prompt_text\) do update/);
  assert.ok(!/delete|drop|truncate/i.test(sql));
});
