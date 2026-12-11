// Pertandingan tahfidz 1 vs 1 di 10 arena. SEMUA penilaian terjadi di sini.
// Client hanya mengirim: mau masuk, pilihan jawaban (A–D), dan mau keluar.
import { ARENA_COUNT, ARENAS, arenaAt, arenaLevel } from '../../client/src/arena/layout.ts';
import { CHOICES, ROUNDS, type ArenaSummary, type MatchView } from '../../client/src/arena/types.ts';
import type { ServerMessage } from '../../client/src/net/protocol.ts';

export interface Question {
  id: string; juz: number; surahName: string; ayah: number;
  prompt: string; answer: string;
  /** Tanpa harakat. */
  answerPlain: string;
  /** Tiga lanjutan ayat asli dari soal lain (bukan jawaban), untuk pilihan ganda. */
  distractors: string[];
}
export interface ResultRow {
  userId: string; correct: number; timeMs: number; juz: number[];
  result: 'win' | 'loss' | 'draw' | 'forfeit'; points: 0 | 30;
}
export interface ArenaStore {
  /** Soal sesuai level arena: 1 = juz 30, 2 = juz 30+29, 3 = juz 30+29+28. */
  pickQuestions(userIds: string[], level: number): Promise<Question[]>;
  startMatch(matchId: string, arena: number, players: { userId: string; seat: number; name: string }[], questionIds: string[]): Promise<void>;
  /** false = pertandingan sudah ditutup sebelumnya. */
  finishMatch(matchId: string, winnerId: string | null, isDraw: boolean, rows: ResultRow[]): Promise<boolean>;
  cancelMatch(matchId: string): Promise<void>;
}

/** Yang dibutuhkan arena dari dunia. */
export interface ArenaWorld {
  playerOf(memberId: string): { userId: string; name: string; x: number; z: number } | null;
  send(memberId: string, message: ServerMessage): void;
  seatAt(memberId: string, arena: number, seat: number): void;
  release(memberId: string): void;
}

export const TIMINGS = {
  countdownMs: 4000, questionMs: 45_000, revealMs: 7000, resultMs: 15_000,
  /** Batas waktu menyambung ulang sebelum dianggap menyerah. */
  graceMs: 20_000,
  /** Jeda percobaan ulang menyimpan hasil. */
  saveRetryMs: [1000, 2000, 4000, 8000],
};
export type Timings = typeof TIMINGS;

interface Score { correct: number; correctMs: number; totalMs: number; }
interface Seat { userId: string; name: string; memberId: string | null; goneAt: number; score: Score; }
interface Answer { correct: boolean; timeMs: number; }
interface Room {
  arena: number;
  phase: MatchView['phase'] | 'empty';
  seats: (Seat | null)[];
  matchId: string;
  questions: Question[];
  /** Empat pilihan per ronde (sudah diacak) dan indeks yang benar. Indeks benar tidak pernah dikirim. */
  choices: { options: string[]; correct: number }[];
  round: number;
  startedAt: number;
  deadline: number;
  answers: (Answer | null)[];
  reveal: MatchView['reveal'];
  outcomes: (MatchView['outcome'])[];
}

const freshScore = (): Score => ({ correct: 0, correctMs: 0, totalMs: 0 });

/** Jawaban benar terbanyak; lalu waktu jawaban benar tercepat; lalu total waktu tercepat. null = seri. */
export function decideWinner(a: Score, b: Score): 0 | 1 | null {
  if (a.correct !== b.correct) return a.correct > b.correct ? 0 : 1;
  if (a.correct === 0) return null;
  if (a.correctMs !== b.correctMs) return a.correctMs < b.correctMs ? 0 : 1;
  if (a.totalMs !== b.totalMs) return a.totalMs < b.totalMs ? 0 : 1;
  return null;
}

export function createArenas(deps: {
  world: ArenaWorld;
  /** null = arena tidak aktif (lihat setStatus). */
  store: ArenaStore | null;
  newMatchId(): string;
  /** Dipanggil saat daftar arena berubah. */
  onChange(): void;
  /** Hasil sah yang SUDAH tersimpan di database (untuk quest). */
  onSaved?(rows: { userId: string; result: string }[]): void;
  now?: () => number;
  /** Untuk mengacak urutan pilihan; bisa diganti saat tes. */
  random?: () => number;
  timings?: Partial<Timings>;
  log?: (text: string) => void;
}) {
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const time = { ...TIMINGS, ...deps.timings };
  const log = deps.log ?? (() => {});
  let status = { available: false, reason: 'Arena belum siap.' };
  const empty = (arena: number): Room => ({
    arena, phase: 'empty', seats: [null, null], matchId: '', questions: [], choices: [], round: 0, startedAt: 0, deadline: 0,
    answers: [null, null], reveal: null, outcomes: [null, null],
  });
  const rooms = Array.from({ length: ARENA_COUNT }, (_, i) => empty(i + 1));
  /** Pertandingan yang gagal ditutup di database; dibersihkan sebelum arena itu dipakai lagi. */
  const stale = new Map<number, string>();
  const reason = (error: unknown) => (error instanceof Error ? error.message : 'kesalahan');

  function find(predicate: (s: Seat) => boolean): { room: Room; index: number } | null {
    for (const room of rooms) {
      const index = room.seats.findIndex((s) => s && predicate(s));
      if (index >= 0) return { room, index };
    }
    return null;
  }
  const byMember = (memberId: string) => find((s) => s.memberId === memberId);

  function viewFor(room: Room, you: number): MatchView {
    const q = room.questions[room.round - 1];
    const asking = room.phase === 'question' || room.phase === 'reveal';
    const timed = ['countdown', 'question', 'reveal', 'result'].includes(room.phase);
    return {
      arena: room.arena, matchId: room.matchId, phase: room.phase as MatchView['phase'], you,
      players: room.seats.map((s, i) => s && {
        name: s.name, connected: s.memberId !== null, answered: room.answers[i] !== null, correct: s.score.correct,
      }),
      round: room.round,
      endsInMs: timed ? Math.max(0, room.deadline - now()) : null,
      // Hanya potongan ayat. Nomor ayat dan jawaban baru dikirim lewat "reveal" setelah ronde ditutup.
      question: asking && q ? { juz: q.juz, surahName: q.surahName, prompt: q.prompt, options: room.choices[room.round - 1]!.options } : null,
      reveal: room.phase === 'reveal' ? room.reveal : null,
      outcome: room.phase === 'result' ? room.outcomes[you] ?? null : null,
    };
  }
  function publish(room: Room) {
    room.seats.forEach((s, i) => { if (s?.memberId) deps.world.send(s.memberId, { type: 'match', match: viewFor(room, i) }); });
  }

  /** Mengeluarkan satu kursi dan memberi tahu pemiliknya. */
  function vacate(room: Room, index: number) {
    const seat = room.seats[index];
    room.seats[index] = null;
    if (seat?.memberId) {
      deps.world.release(seat.memberId);
      deps.world.send(seat.memberId, { type: 'match', match: null });
    }
  }
  function reset(room: Room) {
    room.seats.forEach((_, i) => vacate(room, i));
    Object.assign(room, empty(room.arena));
    deps.onChange();
  }
  function notify(room: Room, text: string) {
    for (const s of room.seats) if (s?.memberId) deps.world.send(s.memberId, { type: 'notice', text });
  }

  async function start(room: Room) {
    const store = deps.store!;
    const matchId = deps.newMatchId();
    room.phase = 'preparing';
    room.matchId = matchId;
    publish(room); deps.onChange();
    const seats = room.seats.map((s) => s!);
    // Selama menunggu database, ruangan bisa saja sudah dibubarkan.
    const stillMine = () => room.phase === 'preparing' && room.matchId === matchId;
    try {
      const old = stale.get(room.arena);
      if (old) { await store.cancelMatch(old); stale.delete(room.arena); }
      const questions = await store.pickQuestions(seats.map((s) => s.userId), arenaLevel(room.arena));
      if (!stillMine()) return;
      if (questions.length !== ROUNDS || new Set(questions.map((q) => q.id)).size !== ROUNDS) throw new Error('soal tidak lengkap');
      if (questions.some((q) => q.distractors.length !== CHOICES - 1 || new Set([q.answer, ...q.distractors]).size !== CHOICES)) throw new Error('pilihan jawaban tidak lengkap');
      await store.startMatch(matchId, room.arena, seats.map((s, i) => ({ userId: s.userId, seat: i + 1, name: s.name })), questions.map((q) => q.id));
      if (!stillMine()) return void cancel(room.arena, matchId);
      room.questions = questions;
      room.choices = questions.map((q) => {
        const options = [q.answer, ...q.distractors];
        for (let i = options.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [options[i], options[j]] = [options[j]!, options[i]!];
        }
        return { options, correct: options.indexOf(q.answer) };
      });
      room.phase = 'countdown';
      room.deadline = now() + time.countdownMs;
      log(`arena ${room.arena}: pertandingan dimulai`);
      publish(room);
    } catch (error) {
      log(`arena ${room.arena}: gagal memulai: ${reason(error)}`);
      if (!stillMine()) return;
      void cancel(room.arena, matchId);
      notify(room, 'Pertandingan gagal disiapkan server. Coba lagi sebentar.');
      reset(room);
    }
  }

  async function cancel(arena: number, matchId: string) {
    try {
      await deps.store!.cancelMatch(matchId);
    } catch (error) {
      stale.set(arena, matchId);
      log(`arena ${arena}: pembatalan belum tersimpan: ${reason(error)}`);
    }
  }

  function showQuestion(room: Room, round: number) {
    room.round = round;
    room.phase = 'question';
    room.answers = [null, null];
    room.reveal = null;
    room.startedAt = now();
    room.deadline = room.startedAt + time.questionMs;
    publish(room);
  }

  /** Menilai ronde berjalan. Sesudah ini jawaban benar boleh ditampilkan. */
  function closeRound(room: Room) {
    const q = room.questions[room.round - 1]!;
    room.reveal = {
      answer: q.answer, surahName: q.surahName, ayah: q.ayah,
      results: room.seats.map((s, i) => {
        const a = room.answers[i];
        const timeMs = a?.timeMs ?? time.questionMs;
        if (s) {
          s.score.totalMs += timeMs;
          if (a?.correct) { s.score.correct++; s.score.correctMs += timeMs; }
        }
        return { answered: !!a, correct: !!a?.correct, timeMs };
      }),
    };
    room.phase = 'reveal';
    room.deadline = now() + time.revealMs;
  }

  /** Menyimpan hasil, lalu baru menampilkannya. Poin tidak pernah diumumkan sebelum database setuju. */
  async function conclude(room: Room, winner: 0 | 1 | null, forfeiter: number | null) {
    const seats = room.seats.map((s) => s!);
    const matchId = room.matchId;
    const juz = [...new Set(room.questions.slice(0, room.round).map((q) => q.juz))].sort();
    const rows: ResultRow[] = seats.map((s, i) => ({
      userId: s.userId, correct: s.score.correct, timeMs: s.score.totalMs, juz,
      result: winner === null ? 'draw' : i === winner ? 'win' : i === forfeiter ? 'forfeit' : 'loss',
      points: winner === i && s.score.correct > 0 ? 30 : 0,
    }));
    const scores = seats.map((s) => ({ correct: s.score.correct, timeMs: s.score.totalMs }));
    room.phase = 'saving';
    publish(room);

    let saved = false, closedElsewhere = false;
    for (let attempt = 0; ; attempt++) {
      try {
        const accepted = await deps.store!.finishMatch(matchId, winner === null ? null : seats[winner]!.userId, winner === null, rows);
        // "Sudah ditutup" setelah percobaan sebelumnya berarti percobaan itu sebenarnya berhasil.
        saved = accepted || attempt > 0;
        closedElsewhere = !saved;
        break;
      } catch (error) {
        log(`arena ${room.arena}: gagal menyimpan hasil (percobaan ${attempt + 1}): ${reason(error)}`);
        const delay = time.saveRetryMs[attempt];
        if (delay === undefined) break;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    if (saved) deps.onSaved?.(rows.map((r) => ({ userId: r.userId, result: r.result })));
    if (!saved && !closedElsewhere) void cancel(room.arena, matchId);
    if (room.matchId !== matchId) return;

    room.outcomes = rows.map((row, i) => ({
      kind: !saved ? 'cancelled' as const : row.result === 'win' ? 'win' as const : row.result === 'draw' ? 'draw' as const : 'loss' as const,
      points: saved ? row.points : 0,
      saved,
      reason: !saved ? 'Hasil gagal disimpan ke database, jadi tidak ada poin yang tercatat.'
        : forfeiter !== null ? (i === forfeiter ? 'Kamu keluar dari pertandingan.' : 'Lawan keluar dari pertandingan.')
        : winner === null ? 'Seri. Tidak ada poin.' : '',
      scores,
    }));
    room.phase = 'result';
    room.deadline = now() + time.resultMs;
    log(`arena ${room.arena}: selesai${saved ? '' : ' (tidak tersimpan)'}`);
    publish(room);
  }

  /** Pemain di kursi `index` menyerah atau tidak kembali. */
  function forfeit(room: Room, index: number) {
    const other = 1 - index as 0 | 1;
    const winner = room.seats[other]!;
    // Jawaban yang sudah dikirim pada ronde berjalan tetap dihitung.
    if (room.phase === 'question' && room.answers[other]) closeRound(room);
    if (winner.score.correct > 0) return void conclude(room, other, index);
    // Tanpa satu pun jawaban benar tidak ada poin; mencegah poin gratis dari lawan yang sekadar keluar.
    void cancel(room.arena, room.matchId);
    room.outcomes = [0, 1].map((i) => ({
      kind: 'cancelled' as const, points: 0, saved: false,
      reason: i === index ? 'Kamu keluar. Pertandingan dibatalkan.' : 'Lawan keluar sebelum kamu menjawab benar, jadi pertandingan dibatalkan tanpa poin.',
      scores: room.seats.map((s) => ({ correct: s!.score.correct, timeMs: s!.score.totalMs })),
    }));
    room.phase = 'result';
    room.deadline = now() + time.resultMs;
    publish(room);
  }

  const running = (room: Room) => room.phase === 'countdown' || room.phase === 'question' || room.phase === 'reveal';

  return {
    status: () => status,
    setStatus(available: boolean, text: string) { status = { available: available && !!deps.store, reason: text }; deps.onChange(); },
    summary(): ArenaSummary[] {
      return rooms.map((r) => ({
        arena: r.arena, phase: r.phase === 'empty' ? 'empty' : r.phase === 'waiting' ? 'waiting' : 'playing',
        names: r.seats.flatMap((s) => (s ? [s.name] : [])),
      }));
    },

    join(memberId: string, arena: number) {
      const refuse = (text: string) => deps.world.send(memberId, { type: 'notice', text });
      const player = deps.world.playerOf(memberId);
      const room = rooms[arena - 1];
      if (!player || !room || !ARENAS[arena - 1]) return;
      if (!status.available) return refuse(status.reason);
      if (find((s) => s.userId === player.userId)) return refuse('Kamu sudah duduk di sebuah arena.');
      if (arenaAt(player.x, player.z) !== arena) return refuse('Masuk dulu ke dalam arena itu.');
      if (room.phase !== 'empty' && room.phase !== 'waiting') return refuse('Arena itu sedang dipakai.');
      const index = room.seats.findIndex((s) => !s);
      if (index < 0) return refuse('Arena itu penuh.');
      room.seats[index] = { userId: player.userId, name: player.name, memberId, goneAt: 0, score: freshScore() };
      deps.world.seatAt(memberId, arena, index);
      if (room.seats.every(Boolean)) return void start(room);
      room.phase = 'waiting';
      publish(room); deps.onChange();
    },

    answer(memberId: string, matchId: string, round: number, choice: number) {
      const at = byMember(memberId);
      if (!at) return;
      const { room, index } = at;
      if (!Number.isInteger(choice) || choice < 0 || choice >= CHOICES) return;
      // Jawaban untuk ronde lain, terlambat, atau jawaban kedua diabaikan.
      if (room.phase !== 'question' || room.matchId !== matchId || room.round !== round || room.answers[index] || now() > room.deadline) return;
      room.answers[index] = { correct: choice === room.choices[round - 1]!.correct, timeMs: Math.max(0, now() - room.startedAt) };
      if (room.answers.every(Boolean)) closeRound(room);
      publish(room);
    },

    /** Pemain menekan tombol keluar. */
    leave(memberId: string) {
      const at = byMember(memberId);
      if (!at) return;
      const { room, index } = at;
      if (running(room)) {
        forfeit(room, index);
        return vacate(room, index);
      }
      if (room.phase === 'saving') return; // hasil sedang disimpan
      if (room.phase === 'preparing') { room.phase = 'waiting'; room.matchId = ''; }
      vacate(room, index);
      if (room.phase === 'result' || !room.seats.some(Boolean)) return reset(room);
      publish(room); deps.onChange();
    },

    /** Koneksi putus. Kursi di pertandingan berjalan ditahan sampai batas waktu. */
    disconnect(memberId: string) {
      const at = byMember(memberId);
      if (!at) return;
      const { room, index } = at;
      const seat = room.seats[index]!;
      seat.memberId = null;
      seat.goneAt = now();
      if (running(room) || room.phase === 'saving') return publish(room);
      if (room.phase === 'preparing') { room.phase = 'waiting'; room.matchId = ''; }
      room.seats[index] = null;
      if (room.phase === 'result' || !room.seats.some(Boolean)) return reset(room);
      publish(room); deps.onChange();
    },

    /** Akun yang sama tersambung lagi: kembalikan ke kursinya. */
    reattach(userId: string, memberId: string) {
      const at = find((s) => s.userId === userId && s.memberId === null);
      if (!at) return;
      at.room.seats[at.index]!.memberId = memberId;
      deps.world.seatAt(memberId, at.room.arena, at.index);
      publish(at.room);
    },

    tick() {
      const t = now();
      for (const room of rooms) {
        if (running(room)) {
          const expired = room.seats.flatMap((s, i) => (s && s.memberId === null && t - s.goneAt >= time.graceMs ? [i] : []));
          if (expired.length) {
            if (room.seats.every((s) => s?.memberId === null)) { void cancel(room.arena, room.matchId); reset(room); continue; }
            forfeit(room, expired[0]!);
            vacate(room, expired[0]!);
            continue;
          }
        }
        if (t < room.deadline) continue;
        if (room.phase === 'countdown') showQuestion(room, 1);
        else if (room.phase === 'question') { closeRound(room); publish(room); }
        else if (room.phase === 'reveal') {
          if (room.round < ROUNDS) showQuestion(room, room.round + 1);
          else {
            const winner = decideWinner(room.seats[0]!.score, room.seats[1]!.score);
            void conclude(room, winner, null);
          }
        } else if (room.phase === 'result') reset(room);
      }
    },
  };
}
export type Arenas = ReturnType<typeof createArenas>;
