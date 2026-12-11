// BERKAS UJI: kata-kata dari huruf Arab ACAK. Ini BUKAN ayat Al-Qur'an dan tidak boleh masuk database asli.
import { AYAH_COUNTS, FIRST_SURAH } from '../../../tools/questionImport.ts';

const LETTERS = 'بتثجحخدذرزسشصضطظعغفقكلمنهوي';
const FATHA = 'َ';

export function fakeCorpus(edit: (key: string, words: string[]) => string[] = (_, w) => w) {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const shown: string[] = [], plain: string[] = [];
  AYAH_COUNTS.forEach((count, i) => {
    const surah = FIRST_SURAH + i;
    for (let ayah = 1; ayah <= count; ayah++) {
      const words = edit(`${surah}:${ayah}`, Array.from({ length: 4 + random(12) }, () =>
        Array.from({ length: 4 }, () => LETTERS[random(LETTERS.length)]).join('')));
      plain.push(`${surah}|${ayah}|${words.join(' ')}`);
      shown.push(`${surah}|${ayah}|${words.map((w) => [...w].join(FATHA) + FATHA).join(' ')}`);
    }
  });
  const footer = '\n\n#====\n#  Tanzil Quran Text (UJI BUATAN, bukan Tanzil)\n#====\n';
  return { display: shown.join('\n') + footer, plain: plain.join('\n') + footer };
}
