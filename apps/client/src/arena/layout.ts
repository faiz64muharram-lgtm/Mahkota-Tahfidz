// Letak 15 arena tahfidz di selatan masjid, tiga baris menurut level juz. Dipakai client (tampilan, tombol) dan server (jarak, kursi).

export const ARENA_COUNT = 15;
/** Level arena: 1 = arena 1-5 (juz 30), 2 = arena 6-10 (juz 30+29), 3 = arena 11-15 (juz 30+29+28). */
export const ARENA_LEVELS: readonly { level: number; juz: readonly number[]; label: string }[] = [
  { level: 1, juz: [30], label: 'Juz 30' },
  { level: 2, juz: [30, 29], label: 'Juz 30 + 29' },
  { level: 3, juz: [30, 29, 28], label: 'Juz 30 + 29 + 28' },
];
export const arenaLevel = (arena: number): number => Math.min(3, Math.max(1, Math.ceil(arena / 5)));
/** Setengah lebar dan setengah panjang pagar arena. */
export const ARENA_HX = 5.5, ARENA_HZ = 5.5;
export const CHAIR_TOP = 0.48;
export const CHAIR_OFFSET = 1.25;

export const ARENAS: readonly { id: number; x: number; z: number }[] = Array.from({ length: ARENA_COUNT }, (_, i) => ({
  id: i + 1, x: (i % 5) * 20 - 40, z: 80 + Math.floor(i / 5) * 17,
}));

/** Arena yang sedang dimasuki, atau null. */
export function arenaAt(x: number, z: number): number | null {
  return ARENAS.find((a) => Math.abs(x - a.x) < ARENA_HX && Math.abs(z - a.z) < ARENA_HZ)?.id ?? null;
}

/** Posisi kursi: berhadapan di kiri dan kanan meja. */
export function chair(arena: number, seat: number): { x: number; z: number; yaw: number } {
  const a = ARENAS[arena - 1]!, side = seat === 0 ? -1 : 1;
  return { x: a.x + side * CHAIR_OFFSET, z: a.z, yaw: (-side * Math.PI) / 2 };
}
/** Tempat berdiri setelah bangkit: di belakang kursi. */
export function standingSpot(arena: number, seat: number): { x: number; z: number } {
  const c = chair(arena, seat);
  return { x: c.x + (seat === 0 ? -1 : 1) * 1.1, z: c.z };
}

/** Nama arena untuk tampilan, mis. "Arena 7 · Juz 30 + 29". */
export const arenaTitle = (arena: number): string => `Arena ${arena} · ${ARENA_LEVELS[arenaLevel(arena) - 1]!.label}`;
