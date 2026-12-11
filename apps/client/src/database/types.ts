import type { Customization } from '../character/catalog.ts';

export type AppRole = 'player' | 'admin' | 'super_admin';
export type CharacterGender = 'ikhwan' | 'akhwat';

export interface Profile {
  id: string;
  email: string;
  username: string | null;
  created_at: string;
}

export interface PlayerBundle {
  profile: Profile;
  role: AppRole;
  level: number;
  xp: number;
  hifzhPoints: number;
  /** null = pemain belum menyelesaikan kustomisasi. */
  character: Customization | null;
  /** Cinematic kedatangan sudah pernah ditonton atau dilewati (tersimpan di database). */
  cinematicSeen: boolean;
}

export interface PetRow { id: string; name: string; questTitle: string; owned: boolean; active: boolean; }
export interface QuestRow { id: string; title: string; description: string; target: number; progress: number; xp: number; completed: boolean; }
export interface LeaderboardRow { rank: number; username: string; totalPoints: number; wins: number; }
export interface MatchHistoryRow {
  matchId: string; finishedAt: string | null; arena: number; opponent: string; result: string;
  myCorrect: number; opponentCorrect: number; totalTimeMs: number; juz: number[]; points: number;
}

/** Soal main sendiri: tanpa jawaban benar (baru dibuka database setelah dijawab). */
export interface SoloQuestion { juz: number; surahName: string; ayah: number; prompt: string; options: string[]; }
export interface SoloSession { id: string; questions: SoloQuestion[]; }
export interface SoloResult { correct: boolean; correctIndex: number; answer: string; score: number; finished: boolean; }
