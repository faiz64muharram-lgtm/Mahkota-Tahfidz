import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeCustomization, sameCustomization, type Customization } from '../character/catalog.ts';
import type { AppRole, CharacterGender, LeaderboardRow, QuestRow, PetRow, MatchHistoryRow, PlayerBundle, Profile, SoloResult, SoloSession } from './types.ts';

export interface PlayerService {
  load(): Promise<PlayerBundle>;
  setUsername(expectedUserId: string, username: string): Promise<void>;
  /** Menyimpan lalu membaca ulang. Berhasil hanya bila isi database sama dengan yang dikirim. */
  saveCharacter(expectedUserId: string, character: Customization): Promise<Customization>;
  /** Menandai cinematic sudah ditonton, lalu memastikannya benar-benar tersimpan. */
  markCinematicSeen(expectedUserId: string): Promise<void>;
  /** Dihitung di database. Gagal (mis. migration 005 belum dijalankan) = error, bukan data kosong. */
  /** Total Hifzh Points terbaru, dihitung database. */
  points(): Promise<number>;
  leaderboard(limit?: number): Promise<LeaderboardRow[]>;
  quests(): Promise<QuestRow[]>;
  /** Membuka bundle sesuai Hifzh Points (dicek database), lalu mengembalikan item bundle yang dimiliki. ok=false: migration 008 belum dijalankan. */
  unlocks(): Promise<{ owned: string[]; ok: boolean }>;
  /** Hanya admin (dicek database): buka semua outfit/bundle/pet untuk akun sendiri. Hifzh Points tidak berubah. */
  adminUnlockAll(): Promise<{ items: number; pets: number }>;
  pets(): Promise<PetRow[]>;
  /** null = tanpa pet. */
  setActivePet(petId: string | null): Promise<void>;
  history(): Promise<MatchHistoryRow[]>;
  /** Main sendiri: 5 soal dari juz pilihan (28/29/30). Tidak memberi Hifzh Points. */
  soloStart(juz: number[]): Promise<SoloSession>;
  /** choice 0-3, atau -1 bila waktu habis. Jawaban benar baru dikirim setelah ini. */
  soloAnswer(session: string, n: number, choice: number): Promise<SoloResult>;
}

export function createPlayerService(db: SupabaseClient): PlayerService {
  async function loadCharacter(userId: string): Promise<{ character: Customization | null; cinematicSeen: boolean }> {
    const [character, custom] = await Promise.all([
      db.from('characters').select('gender,cinematic_seen_at').eq('user_id', userId).maybeSingle(),
      db.from('character_customizations').select('outfit,colors').eq('user_id', userId).maybeSingle(),
    ]);
    if (character.error) throw character.error;
    if (custom.error) throw custom.error;
    // Belum ada salah satunya = kustomisasi belum selesai.
    if (!character.data || !custom.data) return { character: null, cinematicSeen: false };
    return {
      character: normalizeCustomization(character.data.gender as CharacterGender, custom.data.outfit, custom.data.colors),
      cinematicSeen: character.data.cinematic_seen_at != null,
    };
  }

  /** Mencegah data akun A tertulis ke akun B bila akun diganti di tab lain. */
  async function assertSameAccount(expectedUserId: string) {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (data.session?.user.id !== expectedUserId) throw new Error('account_changed');
  }

  return {
    async load() {
      const ensured = await db.rpc('ensure_profile');
      if (ensured.error) throw ensured.error;
      const profile = ensured.data as Profile;

      // RLS sudah membatasi ke baris sendiri; filter eksplisit tetap dipakai agar jelas.
      const [role, stats, points, character] = await Promise.all([
        db.from('user_roles').select('role').eq('user_id', profile.id).single(),
        db.from('player_statistics').select('level,xp').eq('user_id', profile.id).single(),
        db.rpc('get_my_hifzh_points'),
        loadCharacter(profile.id),
      ]);
      for (const r of [role, stats]) if (r.error) throw r.error;
      // Migration 005 belum dijalankan: poin ditampilkan 0 dan lobi tetap bisa dibuka.
      const pointsTotal = points.error ? 0 : Number(points.data ?? 0);

      return {
        profile,
        role: role.data!.role as AppRole,
        level: stats.data!.level as number,
        xp: stats.data!.xp as number,
        hifzhPoints: pointsTotal,
        ...character,
      };
    },
    async soloStart(juz) {
      const { data, error } = await db.rpc('solo_start', { p_juz: juz });
      if (error) throw error;
      const d = data as { session: string; questions: { juz: number; surah_name: string; ayah: number; prompt: string; options: string[] }[] };
      return { id: d.session, questions: d.questions.map((q) => ({ juz: q.juz, surahName: q.surah_name, ayah: q.ayah, prompt: q.prompt, options: q.options })) };
    },
    async soloAnswer(session, n, choice) {
      const { data, error } = await db.rpc('solo_answer', { p_session: session, p_n: n, p_choice: choice });
      if (error) throw error;
      const d = data as { correct: boolean; correct_index: number; answer: string; score: number; finished: boolean };
      return { correct: d.correct, correctIndex: d.correct_index, answer: d.answer, score: d.score, finished: d.finished };
    },
    async points() {
      const { data, error } = await db.rpc('get_my_hifzh_points');
      if (error) throw error;
      return Number(data ?? 0);
    },
    async unlocks() {
      const { data, error } = await db.rpc('claim_point_bundles');
      if (error || !Array.isArray(data)) return { owned: [], ok: false };
      return { owned: data.map(String), ok: true };
    },
    async adminUnlockAll() {
      const { data, error } = await db.rpc('admin_unlock_all');
      if (error) throw error;
      const r = (data ?? {}) as Record<string, unknown>;
      return { items: Number(r.items ?? 0), pets: Number(r.pets ?? 0) };
    },
    async pets() {
      const { data, error } = await db.rpc('get_my_pets');
      if (error) throw error;
      return (data as Record<string, unknown>[]).map((r): PetRow => ({
        id: String(r.id), name: String(r.name), questTitle: String(r.quest_title ?? ''), owned: r.owned === true, active: r.active === true,
      }));
    },
    async setActivePet(petId) {
      const { error } = await db.rpc('set_active_pet', { p_pet: petId });
      if (error) throw error;
    },
    async quests() {
      const { data, error } = await db.rpc('get_my_quests');
      if (error) throw error;
      return (data as Record<string, unknown>[]).map((r): QuestRow => ({
        id: String(r.id), title: String(r.title), description: String(r.description), target: Number(r.target),
        progress: Number(r.progress), xp: Number(r.xp_reward), completed: r.completed === true,
      }));
    },
    async leaderboard(limit = 20) {
      const { data, error } = await db.rpc('get_hifzh_leaderboard', { p_limit: limit });
      if (error) throw error;
      return (data as { rank: number; username: string; total_points: number; wins: number }[]).map((r) => ({
        rank: Number(r.rank), username: r.username, totalPoints: Number(r.total_points), wins: Number(r.wins),
      }));
    },
    async history() {
      const { data, error } = await db.rpc('get_my_match_history', { p_limit: 20 });
      if (error) throw error;
      return (data as Record<string, unknown>[]).map((r) => ({
        matchId: String(r.match_id), finishedAt: (r.finished_at as string | null) ?? null, arena: Number(r.arena_number),
        opponent: String(r.opponent_name ?? ''), result: String(r.result), myCorrect: Number(r.my_correct),
        opponentCorrect: Number(r.opponent_correct), totalTimeMs: Number(r.total_time_ms), juz: (r.juz_played as number[]) ?? [], points: Number(r.points),
      }));
    },
    async setUsername(expectedUserId, username) {
      await assertSameAccount(expectedUserId);
      const { error } = await db.rpc('set_username', { p_username: username });
      if (error) throw error;
    },
    async markCinematicSeen(expectedUserId) {
      await assertSameAccount(expectedUserId);
      const { error } = await db.rpc('mark_cinematic_seen');
      if (error) throw error;
      if (!(await loadCharacter(expectedUserId)).cinematicSeen) throw new Error('save_not_verified');
    },
    async saveCharacter(expectedUserId, character) {
      await assertSameAccount(expectedUserId);
      const { error } = await db.rpc('save_character', {
        p_gender: character.gender, p_outfit: character.outfit, p_colors: character.colors,
      });
      if (error) throw error;
      const stored = (await loadCharacter(expectedUserId)).character;
      if (!stored || !sameCustomization(stored, character)) throw new Error('save_not_verified');
      return stored;
    },
  };
}
