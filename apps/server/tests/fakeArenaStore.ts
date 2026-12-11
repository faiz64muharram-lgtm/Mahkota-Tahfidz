// Penyimpanan arena tiruan. "Soal" berisi huruf acak tanpa makna, BUKAN teks Al-Qur'an.
import type { ArenaStore, Question, ResultRow } from '../src/arena.ts';

export const fakeQuestions = (): Question[] => ['ثضغ ظذخ', 'قشص طزف', 'كمن لبد', 'جحه وعس', 'يتر خظغ'].map((answer, i) => ({
  id: `q${i + 1}`, juz: [28, 29, 30, 28, 29][i]!, surahName: `Uji ${i + 1}`, ayah: 70 + i, prompt: `سسس ${'ا'.repeat(i + 2)}`,
  answer, answerPlain: answer, distractors: [1, 2, 3].map((k) => `${answer.split(' ')[0]}${'ك'.repeat(k)} ${answer.split(' ')[1]}`),
}));

export function createFakeArenaStore() {
  const started: string[] = [], cancelled: string[] = [];
  const finished: { matchId: string; winner: string | null; isDraw: boolean; rows: ResultRow[] }[] = [];
  const fail = { pick: 0, start: 0, finish: 0, cancel: 0, /** simpan berhasil tetapi balasannya hilang */ lostReply: 0 };
  const boom = (key: keyof typeof fail) => { if (fail[key] > 0) { fail[key]--; throw new Error(`gagal ${key}`); } };
  const store: ArenaStore = {
    async pickQuestions() { boom('pick'); return fakeQuestions(); },
    async startMatch(matchId) { boom('start'); started.push(matchId); },
    async finishMatch(matchId, winner, isDraw, rows) {
      boom('finish');
      if (cancelled.includes(matchId) || finished.some((f) => f.matchId === matchId)) return false;
      finished.push({ matchId, winner, isDraw, rows });
      if (fail.lostReply > 0) { fail.lostReply--; throw new Error('balasan hilang'); }
      return true;
    },
    async cancelMatch(matchId) { boom('cancel'); cancelled.push(matchId); },
  };
  return { store, started, cancelled, finished, fail };
}
