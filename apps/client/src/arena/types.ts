// Bentuk data pertandingan yang dikirim server. Jawaban benar HANYA ada di bagian "reveal".

export const ROUNDS = 5;
export const ANSWER_MAX = 300;
/** Jumlah pilihan jawaban per soal (A–D). */
export const CHOICES = 4;

export interface ArenaSummary { arena: number; phase: 'empty' | 'waiting' | 'playing'; names: string[]; }

export type MatchPhase = 'waiting' | 'preparing' | 'countdown' | 'question' | 'reveal' | 'saving' | 'result';

export interface MatchView {
  arena: number;
  matchId: string;
  phase: MatchPhase;
  /** Nomor kursi penerima pesan ini. */
  you: number;
  players: ({ name: string; connected: boolean; answered: boolean; correct: number } | null)[];
  round: number;
  /** Sisa waktu fase ini saat pesan dibuat. */
  endsInMs: number | null;
  /** options: 4 pilihan lanjutan (urutan sudah diacak server). Server tidak mengirim mana yang benar. */
  question: { juz: number; surahName: string; prompt: string; options: string[] } | null;
  reveal: { answer: string; surahName: string; ayah: number; results: { answered: boolean; correct: boolean; timeMs: number }[] } | null;
  outcome: {
    kind: 'win' | 'loss' | 'draw' | 'cancelled';
    points: number;
    /** true hanya bila database sudah mengonfirmasi hasilnya. */
    saved: boolean;
    reason: string;
    scores: { correct: number; timeMs: number }[];
  } | null;
}
