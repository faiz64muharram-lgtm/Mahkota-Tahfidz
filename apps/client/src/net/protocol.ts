// Pesan antara client dan server game. Semua pesan dari client divalidasi ulang di server.
import type { ArenaSummary, MatchView } from '../arena/types.ts';
import type { Customization } from '../character/catalog.ts';
import type { Anim } from '../character/pose.ts';
import type { Command, Sim } from '../world/actions.ts';
import type { Run } from '../world/parkour.ts';
import type { AdminMode } from '../world/adminMode.ts';

export const PROTOCOL = 7;
export const CHAT_MAX = 200;
export const MAX_COMMANDS = 30;
export const REPORT_REASONS = [
  ['bad_language', 'Kata-kata kasar'], ['harassment', 'Mengganggu pemain lain'], ['inappropriate_name', 'Nama tidak pantas'],
  ['cheating', 'Kecurangan'], ['other', 'Lainnya'],
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number][0];

/** Kode penutupan WebSocket. Selain yang di sini, client mencoba menyambung ulang. */
export const CLOSE = { replaced: 4001, banned: 4003, unauthorized: 4004, noCharacter: 4005, outdated: 4006, full: 4008, kicked: 4009 } as const;

export interface PublicPlayer { id: string; name: string; look: Customization; blocked: boolean; /** Pet pendamping (id) atau null. */ pet: string | null; }
/** Keadaan pemain lain yang dikirim berkala. */
export interface RemoteState {
  id: string; x: number; y: number; z: number; yaw: number; distance: number;
  anim: Anim;
  /** Tinggi alas duduk bila sedang duduk. */
  seatY: number | null;
}

/** Perintah admin. Server memeriksa role di database setiap kali; pemain biasa selalu ditolak. */
export type AdminAction =
  | { kind: 'mode'; mode: AdminMode }
  | { kind: 'teleport'; x: number; z: number; y: number }
  | { kind: 'teleportTo'; id: string }
  | { kind: 'kick'; id: string }
  | { kind: 'announce'; text: string };

export type ClientMessage =
  | { type: 'admin'; action: AdminAction }
  | { type: 'hello'; protocol: number; token: string }
  | { type: 'input'; commands: Command[] }
  | { type: 'chat'; text: string }
  | { type: 'block'; id: string; blocked: boolean; token: string }
  | { type: 'report'; id: string; reason: ReportReason; details: string; token: string }
  // Arena: client tidak pernah mengirim benar/salah, skor, pemenang, atau poin.
  | { type: 'arenaJoin'; arena: number }
  | { type: 'arenaLeave' }
  // Klaim relik ruang rahasia: server memeriksa posisi dan database; client hanya meminta.
  | { type: 'claimSecret'; item: string }
  | { type: 'arenaAnswer'; matchId: string; round: number; choice: number };

export type ServerMessage =
  | { type: 'welcome'; you: string; name: string; sim: Sim; players: PublicPlayer[]; muted: boolean; /** true bila akun ini admin menurut database. */ admin: boolean; /** Relik ruang rahasia yang sudah diklaim akun ini (dari database). */ secret: string[] }
  /** Relik yang dimiliki dan boost lari yang berlaku menurut server. */
  | { type: 'secret'; items: string[]; boost: number }
  /** Mode admin yang berlaku menurut server. */
  | { type: 'adminMode'; mode: AdminMode }
  | { type: 'join'; player: PublicPlayer }
  | { type: 'leave'; id: string }
  | { type: 'state'; time: number; ack: number; sim: Sim; players: RemoteState[] }
  | { type: 'chat'; from: string; name: string; text: string }
  | { type: 'blocked'; id: string; blocked: boolean }
  | { type: 'notice'; text: string }
  | { type: 'arenas'; available: boolean; reason: string; list: ArenaSummary[] }
  /** null = tidak lagi duduk di arena. */
  | { type: 'match'; match: MatchView | null }
  /** Keadaan resmi parkour (checkpoint/finish) menurut server. best: rekor pribadi dalam detik, null = tidak tersimpan. */
  | { type: 'run'; run: Run; best: number | null; record: boolean; saved: boolean };
