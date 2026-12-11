// Alur cinematic sebagai fungsi murni: waktu -> keadaan mobil, tokoh, kamera, teks. Bisa diuji tanpa WebGL.
import type { Anim } from '../character/pose.ts';

export const DURATION = 66;
export const SEAT_CLIP_Y = 1.0;
export type SceneId = 1 | 2 | 3 | 4;
export const SCENES: { id: SceneId; start: number; title: string }[] = [
  { id: 1, start: 0, title: 'Perjalanan' },
  { id: 2, start: 14, title: 'Tiba di Pesantren' },
  { id: 3, start: 25, title: 'Perpisahan' },
  { id: 4, start: 55, title: 'Hari Pertama' },
];
/** Waktu pergantian sudut kamera mendadak (layar diredupkan sesaat). */
export const CUTS = [7, 14, 25] as const;

export type Who = 'ayah' | 'ibu' | 'santri';
export const SPEAKER: Record<Who, string> = { ayah: 'Ayah', ibu: 'Ibu', santri: 'Santri' };
export const LINES: { from: number; to: number; who: Who; text: string }[] = [
  { from: 2, to: 6.4, who: 'ibu', text: 'Sebentar lagi kita sampai, Nak.' },
  { from: 8.2, to: 13.2, who: 'ayah', text: 'Bismillah. Hari ini awal perjalananmu mencari ilmu.' },
  { from: 31, to: 35, who: 'ayah', text: 'Belajarlah sungguh-sungguh. Hormati gurumu dan sayangi temanmu.' },
  { from: 35.4, to: 39.2, who: 'ibu', text: 'Jaga shalatmu, ya. Doa Ibu selalu menyertaimu.' },
  { from: 39.6, to: 42.6, who: 'santri', text: "Insya Allah. Assalamu'alaikum, Ayah, Ibu." },
  { from: 42.9, to: 44.6, who: 'ayah', text: "Wa'alaikumussalam warahmatullah." },
];

export type CueKind = 'door-open' | 'door-close' | 'arrive';
export const CUES: { at: number; kind: CueKind }[] = [
  { at: 25.2, kind: 'door-open' }, { at: 48.6, kind: 'door-close' }, { at: 62, kind: 'arrive' },
];

export interface ActorState {
  visible: boolean; seated: boolean; x: number; y: number; z: number; yaw: number; scale: number;
  anim: Anim; amount: number; distance: number;
}
export interface CarState { x: number; z: number; heading: number; rolled: number; speed: number; door: number; }
export interface Frame {
  scene: SceneId; car: CarState; actors: Record<Who, ActorState>;
  camera: { eye: number[]; target: number[]; fov: number };
  line: { speaker: string; text: string } | null;
}

type P = [number, number];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: number[], b: number[], k: number) => a.map((v, i) => mix(v, b[i]!, k));

/** Posisi sepanjang garis patah berdasarkan fraksi jarak. */
export function along(path: P[], fraction: number): { x: number; z: number; yaw: number; distance: number } {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const goal = clamp01(fraction) * total;
  let left = goal, i = 0;
  while (i < lengths.length - 1 && left > lengths[i]!) left -= lengths[i++]!;
  const a = path[i]!, b = path[i + 1]!, k = lengths[i] ? clamp01(left / lengths[i]!) : 0;
  return { x: mix(a[0], b[0], k), z: mix(a[1], b[1], k), yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), distance: goal };
}

/** Arah hadap yang dihaluskan: dihitung dari dua titik di sekitar posisi, agar tidak tersentak di tikungan. */
function heading(path: P[], fraction: number, reach: number): number {
  const a = along(path, clamp01(fraction - reach)), b = along(path, clamp01(fraction + reach));
  return Math.atan2(b.x - a.x, b.z - a.z);
}

// ---------- mobil ----------
const PARK_Z = -12;
/** Jalur pulang: putar balik di halaman (menjauhi santri), lalu keluar gerbang. */
export const DEPART: P[] = (() => {
  const points: P[] = [[0, PARK_Z], [0, -9.5]];
  for (let i = 1; i <= 16; i++) { // setengah lingkaran
    const a = (i / 16) * Math.PI;
    points.push([-3.6 + 3.6 * Math.cos(a), -9.5 + 3.6 * Math.sin(a)]);
  }
  points.push([-7.2, -17], [-5.6, -22], [-2, -27], [0, -31], [0, -78]);
  return points;
})();
const DEPART_START = 49.2, DEPART_END = 60;

function carAt(t: number): Omit<CarState, 'speed'> {
  const door = Math.min(ease(span(t, 25.2, 26.2)), 1 - ease(span(t, 47.8, 48.7)));
  if (t < 14) { const z = mix(-142, -64, t / 14); return { x: 0, z, heading: 0, rolled: z + 142, door }; }
  if (t < DEPART_START) { // melambat lalu berhenti di detik 24
    const k = span(t, 14, 24);
    const z = mix(-64, PARK_Z, 1 - (1 - k) ** 1.6);
    return { x: 0, z, heading: 0, rolled: z + 142, door };
  }
  const k = span(t, DEPART_START, DEPART_END) ** 1.5;
  const p = along(DEPART, k);
  return { x: p.x, z: p.z, heading: p.yaw, rolled: 130 + p.distance, door };
}

// ---------- tokoh ----------
const SCALE: Record<Who, number> = { ayah: 0.99, ibu: 0.95, santri: 0.88 };
/** Posisi duduk relatif terhadap mobil (x, tinggi, z). Setir di kanan (x negatif). */
const SEAT: Record<Who, [number, number, number]> = {
  ayah: [-0.42, -0.2, 0.38], ibu: [0.42, -0.19, 0.38], santri: [0.36, -0.11, -0.78],
};
const EXIT: Record<Who, P[]> = {
  ayah: [[-1.55, -11.6], [-1.55, -9.2], [0.4, -8.9], [2.35, -9.45]],
  ibu: [[1.55, -11.6], [2.35, -11.0]],
  santri: [[1.55, -13.0], [2.9, -12.2], [4.35, -10.25]],
};
const FACE: Record<Who, number> = { ayah: Math.PI / 2 + 0.28, ibu: Math.PI / 2 - 0.28, santri: -Math.PI / 2 };
const OUT = [26.4, 30.2] as const;
const BACK = [44.8, 47.9] as const;
const FINAL_WALK: P[] = [[4.35, -10.25], [1.6, -7.6], [0, -4.6], [0, 2.2]];

function seated(who: Who, car: { x: number; z: number; heading: number }): ActorState {
  const [sx, y, sz] = SEAT[who], c = Math.cos(car.heading), s = Math.sin(car.heading);
  return { visible: true, seated: true, x: car.x + c * sx + s * sz, y, z: car.z - s * sx + c * sz,
    yaw: car.heading, scale: SCALE[who], anim: 'sit', amount: 1, distance: 0 };
}

const stand = (who: Who, x: number, z: number, yaw: number, anim: Anim = 'idle', amount = 1, distance = 0): ActorState =>
  ({ visible: true, seated: false, x, y: 0, z, yaw, scale: SCALE[who], anim, amount, distance });

const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const gesture = (t: number, from: number, to: number) => Math.min(ease(span(t, from, from + 0.5)), 1 - ease(span(t, to - 0.5, to)));

function actorAt(who: Who, t: number, car: CarState): ActorState {
  const leaves = who !== 'santri';
  if (t < OUT[0] || (leaves && t >= BACK[1])) return seated(who, car);
  const path = EXIT[who], end = path[path.length - 1]!;
  if (t < OUT[1]) {
    const p = along(path, span(t, ...OUT));
    return stand(who, p.x, p.z, p.yaw, 'walk', gesture(t, OUT[0], OUT[1]), p.distance);
  }
  if (leaves && t >= BACK[0]) {
    const p = along([...path].reverse(), span(t, ...BACK));
    return stand(who, p.x, p.z, p.yaw, 'walk', gesture(t, BACK[0], BACK[1]), p.distance);
  }
  const settle = ease(span(t, OUT[1], OUT[1] + 0.6));
  const arrivalYaw = along(path, 1).yaw;
  const facing = turn(arrivalYaw, FACE[who], settle);

  if (who === 'santri') {
    if (t >= 56.4) {
      const k = span(t, 56.4, 65.4);
      const p = along(FINAL_WALK, k);
      const smooth = heading(FINAL_WALK, k, 0.09);
      return stand(who, p.x, p.z, turn(Math.PI, smooth, ease(span(t, 56.4, 57.4))), 'walk',
        Math.min(ease(span(t, 56.4, 57)), 1 - ease(span(t, 64.6, 65.4))), p.distance);
    }
    if (t >= 50 && t < 55.4) return stand(who, end[0], end[1], turn(FACE.santri, -2.25, ease(span(t, 49.6, 50.4))), 'wave', gesture(t, 50, 55.4));
    if (t >= 55.4) return stand(who, end[0], end[1], turn(-2.25, Math.PI, ease(span(t, 55.4, 56.4))));
    if (t >= 39.4 && t < 42.8) return stand(who, end[0], end[1], facing, 'bow', gesture(t, 39.4, 42.8));
    return stand(who, end[0], end[1], facing);
  }
  const line = LINES.find((l) => l.who === who && t >= l.from && t <= l.to);
  return line ? stand(who, end[0], end[1], facing, 'talk', gesture(t, line.from, line.to)) : stand(who, end[0], end[1], facing);
}

// ---------- kamera ----------
type Shot = { eye: number[]; target: number[]; fov: number };
const shot = (eye: number[], target: number[], fov = 0.75): Shot => ({ eye, target, fov });
const blend = (a: Shot, b: Shot, k: number) => shot(mix3(a.eye, b.eye, k), mix3(a.target, b.target, k), mix(a.fov, b.fov, k));

function cameraAt(t: number, car: CarState, student: ActorState): Shot {
  if (t < 7) { const k = t / 7; return shot([7.4 - 1.6 * k, 2.7 - 0.3 * k, car.z + 6.5 - 4 * k], [0, 1.15, car.z], 0.7); }
  if (t < 14) { const k = span(t, 7, 14); return shot([2.7 + 0.5 * k, 1.75, car.z + 4.4 - 1.2 * k], [0, 1.23, car.z - 0.15], 0.62); }
  if (t < 25) { const k = ease(span(t, 14, 25)); return blend(shot([17, 15, -66], [0, 3, -28], 0.8), shot([10.5, 4.6, -24], [0.5, 1.6, -9], 0.74), k); }

  const arrive = shot([10.5, 4.6, -24], [0.5, 1.6, -9], 0.74);
  const meet = shot([3.9, 1.85, -5.6], [2.95, 1.05, -10.4], 0.6);
  const close = shot([4.6, 1.65, -6.6], [3.2, 1.1, -10.35], 0.55);
  if (t < 30.5) return blend(arrive, meet, ease(span(t, 25, 29.5)));
  if (t < 44.6) return blend(meet, close, ease(span(t, 31, 40)));
  const leave = shot([10.8, 3.4, -6.2], [0, 1.2, -13], 0.8);
  if (t < 55.2) return blend(close, leave, ease(span(t, 44.6, 48.5)));
  // Peralihan ke kamera orang ketiga: di belakang dan sedikit di atas santri.
  const direction = heading(FINAL_WALK, span(t, 56.4, 65.4), 0.3);
  const back = [-Math.sin(direction), -Math.cos(direction)];
  const third = shot([student.x + back[0]! * 3.7, 2.35, student.z + back[1]! * 3.7],
    [student.x - back[0]! * 1.6, 1.25, student.z - back[1]! * 1.6], 0.86);
  return blend(leave, third, ease(span(t, 55.2, 60.5)));
}

export function sample(time: number): Frame {
  const t = Math.min(DURATION, Math.max(0, time));
  const now = carAt(t), soon = carAt(Math.min(DURATION, t + 0.05));
  const car: CarState = { ...now, speed: Math.max(0, soon.rolled - now.rolled) / 0.05 };
  const actors = { ayah: actorAt('ayah', t, car), ibu: actorAt('ibu', t, car), santri: actorAt('santri', t, car) };
  const line = LINES.find((l) => t >= l.from && t <= l.to);
  return {
    scene: [...SCENES].reverse().find((s) => t >= s.start)!.id,
    car, actors,
    camera: cameraAt(t, car, actors.santri),
    line: line ? { speaker: SPEAKER[line.who], text: line.text } : null,
  };
}
