// Papan Juara: datanya dari database (get_hifzh_leaderboard); client tidak bisa mengubahnya.
// Tampilannya ditempel di papan 3D di dunia (signTexture.ts); modul ini hanya menyimpan keadaan datanya.
import type { LeaderboardRow } from '../database/types.ts';

export type BoardState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: LeaderboardRow[] };

export function createBoardUi(onChange: (state: BoardState) => void) {
  let state: BoardState = { kind: 'loading' };
  return {
    set(next: BoardState) { state = next; onChange(state); },
    state: () => state,
  };
}
