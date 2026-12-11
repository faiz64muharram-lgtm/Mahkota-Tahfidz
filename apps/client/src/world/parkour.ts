// Parkour utama (Beginner → Intermediate di satu jalur menara). Data dan aturan murni:
// client memakainya untuk tampilan, SERVER memakainya untuk menentukan checkpoint, waktu, dan finish.
import type { Customization } from '../character/catalog.ts';
import type { Box } from './map.ts';

export interface Spot { x: number; y: number; z: number; }
export interface Platform { x: number; z: number; hx: number; hz: number; top: number; }

export type CourseDifficulty = 'beginner' | 'intermediate' | 'advanced';
export interface CourseStart { x: number; z: number; r: number; }
export interface Course {
  id: string; name: string; difficulty: CourseDifficulty;
  start: CourseStart; platforms: readonly Platform[];
  /** Indeks pijakan yang menjadi checkpoint (berurutan, tepat 3). Checkpoint 0 = titik awal. */
  checkpointPlatforms: readonly [number, number, number];
}
const round1 = (n: number) => Math.round(n * 10) / 10;

export const COURSE_ID = 'utama';
const MAIN: Course = {
  id: COURSE_ID, name: 'Parkour Utama', difficulty: 'beginner',
  /** Titik awal: lantai datar di tanah, bukan benda. */
  start: { x: -32, z: 10, r: 2.2 },
  /** Jalur naik: tiap pijakan 0,7 m lebih tinggi (lompatan maksimal ±0,9 m). */
  platforms: [
    ...[
      [-35.5, 10], [-39, 10], [-42.5, 10], [-46, 10], [-49.2, 11.2], [-50.6, 14.4], [-50.6, 17.9], [-48.8, 20.9], [-45.8, 22.7], [-42.3, 23.2],
    ].map(([x, z], i): Platform => ({ x: x!, z: z!, hx: 1.1, hz: 1.1, top: round1((i + 1) * 0.7) })),
    { x: -37.5, z: 25, hx: 2.8, hz: 3, top: 7.0 },
  ],
  checkpointPlatforms: [2, 5, 8],
};

// ---- Empat lintasan tambahan di sisi timur (x 35–59, z −43…−12). Semua dicek oleh tes jangkauan lompat. ----
const finishPad = (x: number, z: number, top: number): Platform => ({ x, z, hx: 1.8, hz: 1.8, top });

/** Zig-Zag Taman: pijakan bergantian kiri-kanan, naik perlahan. */
const ZIGZAG: Course = (() => {
  const platforms: Platform[] = Array.from({ length: 10 }, (_, i) => ({ x: 37 + (i % 2 ? 1.5 : -1.5), z: -37.6 + i * 3.1, hx: 1.1, hz: 1.1, top: round1(0.5 * (i + 1)) }));
  platforms.push(finishPad(37, -37.6 + 10 * 3.1 + 0.6, 5.5));
  return { id: 'zigzag', name: 'Zig-Zag Taman', difficulty: 'beginner', start: { x: 37, z: -41.2, r: 2.2 }, platforms, checkpointPlatforms: [2, 5, 8] };
})();

/** Titian Sempit: satu garis pijakan kecil, tidak boleh meleset. */
const TITIAN: Course = (() => {
  const platforms: Platform[] = Array.from({ length: 11 }, (_, i) => ({ x: 44.3, z: -37.8 + i * 2.65, hx: 0.6, hz: 0.6, top: round1(0.45 * (i + 1)) }));
  platforms.push(finishPad(44.3, -37.8 + 11 * 2.65 + 0.7, 5.4));
  return { id: 'titian', name: 'Titian Sempit', difficulty: 'intermediate', start: { x: 44.3, z: -41.2, r: 2.2 }, platforms, checkpointPlatforms: [3, 6, 9] };
})();

/** Menara Spiral: memutar naik mengelilingi menara, finish di puncak tengah. */
const SPIRAL: Course = (() => {
  const cx = 51.2, cz = -26, r = 3.2, n = 10;
  const platforms: Platform[] = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / (n - 0.6);
    return { x: round1(cx + Math.cos(a) * r), z: round1(cz + Math.sin(a) * r), hx: 1.0, hz: 1.0, top: round1(0.6 * (i + 1)) };
  });
  platforms.push({ x: cx, z: cz, hx: 1.5, hz: 1.5, top: round1(0.6 * (n + 1)) });
  return { id: 'spiral', name: 'Menara Spiral', difficulty: 'intermediate', start: { x: cx, z: cz - r - 3.2, r: 2.2 }, platforms, checkpointPlatforms: [2, 5, 8] };
})();

/** Tantangan Akhir: pijakan kecil, berliku, dan tinggi. Tempat para jago. */
const TANTANGAN: Course = (() => {
  const wiggle = [0, 1.1, -0.2, 1.2, -0.3, 1.0, -0.4, 1.2, 0, 1.1, -0.3, 1.0, 0.1];
  const platforms: Platform[] = wiggle.map((dx, i) => ({ x: round1(57.2 + dx), z: round1(-37.6 + i * 2.35), hx: 0.7, hz: 0.7, top: round1(0.65 * (i + 1)) }));
  const last = platforms[platforms.length - 1]!;
  platforms.push(finishPad(round1(last.x), round1(last.z + 2.6), round1(last.top + 0.5)));
  return { id: 'tantangan', name: 'Tantangan Akhir', difficulty: 'advanced', start: { x: 57.2, z: -41.2, r: 2.2 }, platforms, checkpointPlatforms: [3, 7, 11] };
})();

export const COURSES: readonly Course[] = [MAIN, ZIGZAG, TITIAN, SPIRAL, TANTANGAN];
export const courseById = (id: string): Course | undefined => COURSES.find((c) => c.id === id);
const mainCourse = (id: string): Course => courseById(id) ?? MAIN;

// Pintasan untuk Parkour Utama (dipakai NPC Faiz, model, dan kode lama).
export const START = MAIN.start;
export const PLATFORMS = MAIN.platforms;
export const FINISH = PLATFORMS[PLATFORMS.length - 1]!;
export const CHECKPOINT_PLATFORMS = MAIN.checkpointPlatforms;
export const CHECKPOINTS = 3;
/** Pemain berdiri di sini saat sampai: dekat finish, menghadap ke NPC. */
export const NPC = { x: -36.2, z: 26.8, yaw: Math.PI * 1.25, y: FINISH.top };
/** Tampilan NPC Faiz Muharram. Memakai pembangun karakter yang sama dengan pemain, jadi wajahnya juga tanpa mata. */
export const NPC_LOOK: Customization = { gender: 'ikhwan', outfit: { top: 'koko_hitam', bottom: 'celana_panjang', head: 'peci' }, colors: {} };
/** Batas wajar: waktu lebih cepat dari ini pasti bukan hasil permainan jujur. */
export const MIN_PLAUSIBLE_SECONDS = 12;

/** Penghalang kecil di tempat NPC berdiri supaya tidak bisa ditembus. */
export const npcBox = (): Box => ({ kind: 'box', x: NPC.x, z: NPC.z, hx: 0.35, hz: 0.35, top: NPC.y + 2 });
export const platformBoxes = (): Box[] => COURSES.flatMap((c) => c.platforms.map((p): Box => ({ kind: 'box', x: p.x, z: p.z, hx: p.hx, hz: p.hz, top: p.top })));

export type RunStatus = 'idle' | 'running' | 'finished';
export interface Run { status: RunStatus; /** checkpoint terakhir yang dicapai (0 = awal) */ cp: number; seconds: number; /** lintasan yang sedang dijalani */ course: string; }
export const newRun = (course: string = COURSE_ID): Run => ({ status: 'idle', cp: 0, seconds: 0, course });

const onPlatform = (p: Platform, s: Spot, grounded: boolean) =>
  grounded && Math.abs(s.x - p.x) <= p.hx + 0.1 && Math.abs(s.z - p.z) <= p.hz + 0.1 && Math.abs(s.y - p.top) < 0.15;
const onStart = (c: Course, s: Spot) => Math.hypot(s.x - c.start.x, s.z - c.start.z) <= c.start.r && s.y < 0.3;

/** Titik muncul di checkpoint `cp` (0 = awal). */
export function checkpointSpot(cp: number, courseId: string = COURSE_ID): Spot {
  const c = mainCourse(courseId);
  if (cp <= 0) return { x: c.start.x, y: 0, z: c.start.z };
  const p = c.platforms[c.checkpointPlatforms[Math.min(cp, CHECKPOINTS) - 1]!]!;
  return { x: p.x, y: p.top, z: p.z };
}

/**
 * Maju satu langkah. Aturan:
 * - Waktu mulai saat pemain naik ke pijakan pertama, dan berhenti saat finish.
 * - Checkpoint hanya sah berurutan, dan hanya bila pemain berdiri di atasnya.
 * - Finish hanya sah setelah SEMUA checkpoint.
 * - Kembali ke area awal atau memakai "kembali ke awal" mengulang dari nol.
 */
export function advance(run: Run, sim: Spot & { grounded: boolean }, dt: number, reset = false): Run {
  if (reset) return newRun();
  if (run.status === 'idle') {
    // Waktu mulai saat pemain naik ke pijakan pertama lintasan mana pun; lintasan itulah yang dijalani.
    const started = COURSES.find((c) => onPlatform(c.platforms[0]!, sim, sim.grounded));
    return started ? { status: 'running', cp: 0, seconds: 0, course: started.id } : run;
  }
  const course = mainCourse(run.course);
  if (run.status === 'finished') return onStart(course, sim) ? newRun() : run;
  if (onStart(course, sim) && run.cp === 0) return newRun();
  let { cp } = run;
  const seconds = run.seconds + Math.max(0, dt);
  const next = course.checkpointPlatforms[cp];
  if (next !== undefined && onPlatform(course.platforms[next]!, sim, sim.grounded)) cp++;
  const finish = course.platforms[course.platforms.length - 1]!;
  if (cp === CHECKPOINTS && onPlatform(finish, sim, sim.grounded)) return { status: 'finished', cp, seconds, course: course.id };
  return { status: 'running', cp, seconds, course: course.id };
}

export const formatTime = (seconds: number): string => {
  const total = Math.max(0, seconds), m = Math.floor(total / 60), s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};
