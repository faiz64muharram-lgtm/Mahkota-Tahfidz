// Akses database arena memakai SECRET KEY. Berkas ini hanya berjalan di server.
// Yang dipanggil hanyalah fungsi dari migration 005; tidak ada tulis tabel langsung.
import { ROUNDS } from '../../client/src/arena/types.ts';
import type { ArenaStore, Question } from './arena.ts';
import type { ArenaService } from './server.ts';

/** Pertandingan butuh sampai 3 soal dari satu juz; batas ini memberi sedikit variasi. */
const MIN_PER_JUZ = 5;

export function createArenaService(config: { url: string; secretKey: string; fetch?: typeof fetch }): ArenaService {
  const request = config.fetch ?? fetch;
  // Secret key baru bukan JWT: hanya di header apikey. Key service_role lama juga perlu Authorization.
  const headers: Record<string, string> = {
    apikey: config.secretKey, 'content-type': 'application/json',
    ...(config.secretKey.startsWith('sb_secret_') ? {} : { authorization: `Bearer ${config.secretKey}` }),
  };

  async function rpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const response = await request(`${config.url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(8000),
    });
    const text = await response.text();
    if (!response.ok) {
      // Hanya kode dan pesan database yang dicatat; key dan data soal tidak ikut.
      let code = '';
      try { code = String((JSON.parse(text) as { message?: unknown }).message ?? '').slice(0, 120); } catch { /* bukan JSON */ }
      throw Object.assign(new Error(`database ${response.status} pada ${name}${code ? `: ${code}` : ''}`), { status: response.status });
    }
    return text ? JSON.parse(text) : null;
  }

  const store: ArenaStore = {
    async pickQuestions(userIds, level) {
      const rows = await rpc('arena_pick_questions_level', { p_users: userIds, p_level: level });
      if (!Array.isArray(rows) || rows.length !== ROUNDS) throw new Error('jumlah soal tidak sesuai');
      return rows.map((r: Record<string, unknown>): Question => {
        const q = {
          id: String(r.id), juz: Number(r.juz), surahName: String(r.surah_name), ayah: Number(r.ayah),
          prompt: String(r.prompt ?? ''), answer: String(r.answer ?? ''), answerPlain: String(r.answer_plain ?? ''),
        };
        if (!q.prompt || !q.answer || !q.answerPlain) throw new Error('data soal tidak lengkap');
        const distractors = Array.isArray(r.distractors) ? r.distractors.map(String) : [];
        if (distractors.length !== 3 || distractors.some((d) => !d)) throw new Error('pilihan jawaban tidak lengkap');
        return { ...q, distractors };
      });
    },
    async startMatch(matchId, arena, players, questionIds) {
      await rpc('arena_start_match', {
        p_match: matchId, p_arena: arena, p_questions: questionIds,
        p_players: players.map((p) => ({ user_id: p.userId, seat: p.seat, name: p.name })),
      });
    },
    async finishMatch(matchId, winnerId, isDraw, rows) {
      return (await rpc('arena_finish_match', {
        p_match: matchId, p_winner: winnerId, p_is_draw: isDraw,
        p_results: rows.map((r) => ({ user_id: r.userId, correct: r.correct, time_ms: r.timeMs, juz: r.juz, result: r.result, points: r.points })),
      })) === true;
    },
    async cancelMatch(matchId) { await rpc('arena_cancel_match', { p_match: matchId }); },
  };

  return {
    store,
    async questEvent(userId, event) { await rpc('quest_event', { p_user: userId, p_event: event, p_amount: 1 }); },
    async recordParkour(userId, course, seconds) {
      const row = (await rpc('parkour_record', { p_user: userId, p_course: course, p_ms: Math.round(seconds * 1000) })) as { best_ms?: unknown; improved?: unknown } | null;
      const best = Number(row?.best_ms);
      if (!Number.isFinite(best)) throw new Error('jawaban rekor tidak valid');
      return { bestSeconds: best / 1000, improved: row?.improved === true };
    },
    async claimSecret(userId, item) {
      const row = (await rpc('secret_claim', { p_user: userId, p_item: item })) as { items?: unknown } | null;
      if (!Array.isArray(row?.items)) throw new Error('jawaban klaim tidak valid');
      return row.items.map(String);
    },
    async cancelOpenMatches() { return Number(await rpc('arena_cancel_open_matches')); },
    async readiness() {
      try {
        const rows = (await rpc('arena_question_count')) as { juz: number; total: number }[];
        const short = [28, 29, 30].filter((juz) => Number(rows.find((r) => Number(r.juz) === juz)?.total ?? 0) < MIN_PER_JUZ);
        if (short.length) return { ready: false, reason: `Bank soal juz ${short.join(', ')} belum terisi (lihat docs/PHASE6.md).` };
        return { ready: true, reason: '' };
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 404) return { ready: false, reason: 'Migration 005 belum dijalankan di Supabase.' };
        if (status === 401 || status === 403) return { ready: false, reason: 'Secret key server ditolak Supabase.' };
        throw error;
      }
    },
  };
}
