// Satu "perintah" = input satu frame. Client memprediksi dengan fungsi ini dan server menghitung
// ulang dengan fungsi yang SAMA, jadi posisi resmi selalu hasil hitungan server.
import { CHAIR_TOP, chair, standingSpot } from '../arena/layout.ts';
import { findEmote, type EmoteId } from '../net/emotes.ts';
import { BENCHES } from './map.ts';
import { checkpointSpot, CHECKPOINTS, COURSE_ID, courseById } from './parkour.ts';
import { spawnState, step, type PlayerState } from './physics.ts';
import { canSlide, slideAt, SLIDE } from './pool.ts';
import { NO_ADMIN, type AdminMode } from './adminMode.ts';

export type ActionRequest = EmoteId | 'sit' | 'bench' | 'stand' | 'respawn' | 'checkpoint' | 'slide';
export interface Command {
  seq: number; dt: number; moveX: number; moveY: number; run: boolean; jump: boolean;
  /** Arah kamera (radian), menentukan arah "maju". */
  yaw: number;
  /** Naik (+1) / turun (-1) saat terbang; hanya berlaku bila server mengizinkan mode admin. */
  fly?: number;
  action?: ActionRequest;
  /** Dipakai aksi 'checkpoint': nomor checkpoint tujuan. Server membatasinya ke yang sudah dicapai. */
  cp?: number;
  /** Lintasan untuk aksi 'checkpoint'. Server selalu memakai lintasan run resminya sendiri. */
  course?: string;
}
export type Activity =
  | { kind: 'emote'; id: EmoteId; time: number }
  /** seat = nomor kursi bangku, atau null bila duduk di lantai. */
  | { kind: 'sit'; seat: number | null }
  /** Duduk di kursi arena. Hanya SERVER yang bisa memulai dan mengakhirinya. */
  | { kind: 'arena'; arena: number; seat: number }
  /** Meluncur di perosotan kolam: lintasan ditentukan waktu, bukan input. */
  | { kind: 'slide'; t: number };
export interface Sim extends PlayerState { activity: Activity | null; }

export const MAX_COMMAND_DT = 0.25;
export const BENCH_REACH = 1.5;
const BENCH_TOP = 0.48;
export const spawnSim = (): Sim => ({ ...spawnState(), activity: null });

/** Setiap bangku punya dua kursi. */
export const SEATS = BENCHES.flatMap(([x, z]) => [{ x: x - 0.48, z }, { x: x + 0.48, z }]);

export function nearestSeat(p: { x: number; y: number; z: number }, taken: ReadonlySet<number> = new Set()): number | null {
  let best: number | null = null, distance = BENCH_REACH;
  SEATS.forEach((s, i) => {
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (!taken.has(i) && d < distance && p.y < BENCH_TOP + 0.2) { best = i; distance = d; }
  });
  return best;
}

export function sitAtArena(s: Sim, arena: number, seat: number): Sim {
  const at = chair(arena, seat);
  return { ...s, x: at.x, y: CHAIR_TOP, z: at.z, yaw: at.yaw, speed: 0, vy: 0, grounded: true, activity: { kind: 'arena', arena, seat } };
}
export function leaveArenaSeat(s: Sim): Sim {
  if (s.activity?.kind !== 'arena') return s;
  return { ...s, ...standingSpot(s.activity.arena, s.activity.seat), y: 0, speed: 0, vy: 0, grounded: true, activity: null };
}

/** Berdiri dari bangku menaruh pemain di depan bangku, di sisi yang ia hadapi. */
function standUp(s: Sim): Sim {
  const seat = s.activity?.kind === 'sit' && s.activity.seat !== null ? SEATS[s.activity.seat] : undefined;
  if (!seat) return { ...s, activity: null };
  return { ...s, activity: null, y: 0, z: seat.z + Math.cos(s.yaw) * 0.7, grounded: true, vy: 0 };
}

export function applyCommand(state: Sim, command: Command, takenSeats: ReadonlySet<number> = new Set(), reachedCp = CHECKPOINTS, mode: AdminMode = NO_ADMIN): Sim {
  const dt = Math.max(0, Math.min(MAX_COMMAND_DT, command.dt));
  const moving = Math.hypot(command.moveX, command.moveY) > 0.001 || command.jump || !!command.fly;
  let s = state;
  // Selama di kursi arena, input apa pun (termasuk respawn) tidak memindahkan pemain.
  if (state.activity?.kind === 'arena') return state.speed ? { ...state, speed: 0 } : state;

  if (command.action === 'respawn') return spawnSim();
  // Meluncur: lintasan tetap, input diabaikan. Di ujung, pemain jatuh ke air.
  if (state.activity?.kind === 'slide') {
    const t = state.activity.t + dt;
    if (t >= SLIDE.seconds) return { ...state, ...slideAt(1), vy: -1, speed: 0, grounded: false, activity: null };
    return { ...state, ...slideAt(t / SLIDE.seconds), yaw: Math.PI, vy: 0, speed: 4, grounded: true, activity: { kind: 'slide', t } };
  }
  if (command.action === 'checkpoint') {
    // Hanya ke checkpoint yang sudah dicapai (server yang menentukan batasnya).
    const cp = Math.max(0, Math.min(Math.trunc(command.cp ?? reachedCp), reachedCp, CHECKPOINTS));
    return { ...s, ...checkpointSpot(cp, courseById(command.course ?? COURSE_ID) ? (command.course ?? COURSE_ID) : COURSE_ID), vy: 0, speed: 0, grounded: true, activity: null };
  }
  if (command.action === 'stand') s = standUp(s);
  else if (command.action && s.grounded && !moving) {
    if (command.action === 'slide') {
      if (canSlide(s) && !s.activity) s = { ...s, ...slideAt(0), yaw: Math.PI, speed: 0, vy: 0, activity: { kind: 'slide', t: 0 } };
    } else if (command.action === 'bench') {
      const seat = nearestSeat(s, takenSeats);
      if (seat !== null) {
        const at = SEATS[seat]!;
        // Menghadap ke sisi tempat pemain datang.
        s = { ...s, x: at.x, y: BENCH_TOP, z: at.z, yaw: s.z < at.z ? Math.PI : 0, speed: 0, activity: { kind: 'sit', seat } };
      }
    } else if (command.action === 'sit') {
      if (s.activity?.kind !== 'sit') s = { ...s, activity: { kind: 'sit', seat: null } };
    } else if (findEmote(command.action) && s.activity?.kind !== 'sit') {
      s = { ...s, activity: { kind: 'emote', id: command.action, time: 0 } };
    }
  }

  if (s.activity) {
    if (moving) s = standUp(s);
    else if (s.activity.kind === 'sit') return { ...s, speed: 0 };
    else if (s.activity.kind === 'emote') {
      const time = s.activity.time + dt;
      s = { ...s, activity: time >= findEmote(s.activity.id)!.duration ? null : { ...s.activity, time } };
    }
  }
  if (dt <= 0) return s;
  return { ...s, ...step(s, command, command.yaw, dt, mode), activity: s.activity };
}
