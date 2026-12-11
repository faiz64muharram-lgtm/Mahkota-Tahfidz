// Mode admin (cheat): lari cepat, terbang, tembus dinding, tak terlihat (spectator).
// Hanya diterima server bila akun punya role admin/super_admin menurut DATABASE (bukan nama).
// Mode ini tidak pernah mengubah poin, hasil pertandingan, atau jawaban; saat aktif, pemain tidak bisa
// masuk arena dan rekor parkour tidak dicatat.
export interface AdminMode { speed: number; fly: boolean; noclip: boolean; hidden: boolean; }
export const SPEEDS = [1, 2, 3, 5, 8] as const;
export const FLY_SPEED = 9;
export const FLY_MAX_Y = 80;
export const NO_ADMIN: AdminMode = { speed: 1, fly: false, noclip: false, hidden: false };
export const isCheating = (m: AdminMode): boolean => m.speed > 1 || m.fly || m.noclip || m.hidden;
export const isAdminRole = (role: string | null | undefined): boolean => role === 'admin' || role === 'super_admin';

/** Menyaring mode dari pesan client; nilai tak dikenal ditolak (null). */
export function parseMode(v: unknown): AdminMode | null {
  if (typeof v !== 'object' || v === null) return null;
  const { speed, fly, noclip, hidden } = v as Record<string, unknown>;
  if (!(SPEEDS as readonly unknown[]).includes(speed) || typeof fly !== 'boolean' || typeof noclip !== 'boolean' || typeof hidden !== 'boolean') return null;
  return { speed: speed as number, fly, noclip, hidden };
}

/** Tempat teleport siap pakai untuk panel admin. */
export const TELEPORT_PLACES: readonly { name: string; x: number; z: number; y: number }[] = [
  { name: 'Gerbang / titik muncul', x: 0, z: 0, y: 0 },
  { name: 'Masjid', x: 0, z: 38.5, y: 0.5 },
  { name: 'Kolam renang', x: -34, z: 33, y: 0 },
  { name: 'Menara perosotan', x: -40, z: 55, y: 3 },
  { name: 'Arena 1 (juz 30)', x: -40, z: 77, y: 0 },
  { name: 'Arena 6 (juz 30+29)', x: -40, z: 94, y: 0 },
  { name: 'Arena 11 (juz 30+29+28)', x: -40, z: 111, y: 0 },
  { name: 'Start parkour', x: -32, z: 10, y: 0 },
  { name: 'Mading', x: -10, z: -13, y: 0 },
  { name: 'Kantin', x: -41, z: -2, y: 0 },
];
