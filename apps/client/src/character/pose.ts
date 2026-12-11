// Animasi prosedural per sendi. Data murni; dipakai studio, cinematic, dan nanti multiplayer.
import type { EmoteId } from '../net/emotes.ts';
import { identity, mul, rotate, scale, translate, type Mat4 } from '../studio/math.ts';
import type { Node } from './buildCharacter.ts';

export type Anim = 'idle' | 'walk' | 'run' | 'jump' | 'talk' | 'bow' | 'sit' | 'swim' | 'tread' | EmoteId;
export interface PoseOptions {
  /** 0..1, untuk menghaluskan awal dan akhir gestur. */
  amount?: number;
  /** Jarak tempuh dalam meter, menentukan fase langkah. */
  distance?: number;
  /** Pakaian panjang (gamis/sarung): langkah dan lambaian diperkecil agar kain tidak tembus. */
  longGarment?: boolean;
  modest?: boolean;
}

const PIVOT: Record<Node, [number, number, number]> = {
  root: [0, 0, 0], torso: [0, 0.92, 0], head: [0, 1.45, 0],
  armL: [0.19, 1.32, 0], armR: [-0.19, 1.32, 0], legL: [0.09, 0.9, 0], legR: [-0.09, 0.9, 0],
};
const around = (n: Node, m: Mat4) => { const [x, y, z] = PIVOT[n]; return mul(translate(x, y, z), mul(m, translate(-x, -y, -z))); };

export function pose(anim: Anim, t: number, o: PoseOptions = {}): Record<Node, Mat4> {
  const k = o.amount ?? 1;
  const breath = Math.sin(t * 1.9);
  let bob = 0.0025 * breath, lean = 0, headX = Math.sin(t * 0.8) * 0.018, headY = Math.sin(t * 0.55) * 0.07;
  let legSwing = 0;
  let headZ = 0;
  // x: ayun ke depan (negatif), z: angkat ke samping, y: rapatkan ke tengah saat lengan terjulur.
  const arms = { L: { x: 0, y: 0, z: 0.006 + 0.008 * breath }, R: { x: 0, y: 0, z: -(0.006 + 0.008 * breath) } };

  if (anim === 'walk') {
    const phase = (o.distance ?? 0) * 4.6;
    const swing = Math.sin(phase) * k;
    legSwing = swing * (o.longGarment ? 0.11 : 0.42);
    arms.L.x = -swing * (o.modest ? 0.14 : 0.36);
    arms.R.x = swing * (o.modest ? 0.14 : 0.36);
    bob = Math.abs(Math.cos(phase)) * 0.018 * k;
    headY *= 0.3;
  } else if (anim === 'run') {
    const phase = (o.distance ?? 0) * 3.2;
    const swing = Math.sin(phase) * k;
    legSwing = swing * (o.longGarment ? 0.16 : 0.72);
    arms.L.x = -swing * (o.modest ? 0.24 : 0.75);
    arms.R.x = swing * (o.modest ? 0.24 : 0.75);
    bob = Math.abs(Math.cos(phase)) * 0.035 * k;
    lean = (o.longGarment ? 0.05 : 0.14) * k;
    headY *= 0.2;
  } else if (anim === 'swim') { // gaya bebas: badan condong ke depan dan mengapung di permukaan, lengan mengayuh bergantian
    const stroke = t * 5.2;
    lean = (o.longGarment ? 0.75 : 1.05) * k; bob = 0.5 * k + Math.sin(stroke * 2) * 0.012;
    arms.L.x = -(1.7 + Math.sin(stroke) * 1.15) * k; arms.R.x = -(1.7 - Math.sin(stroke) * 1.15) * k;
    legSwing = Math.sin(stroke * 3) * 0.3 * k;
    headX = -0.55 * k; headY *= 0.1;
  } else if (anim === 'tread') { // berdiam di air: mengapung tegak, lengan mengayuh pelan
    bob = (0.34 + Math.sin(t * 1.6) * 0.03) * k; lean = 0.12 * k;
    arms.L.x = -0.5 * k; arms.R.x = -0.5 * k;
    arms.L.z = (0.35 + Math.sin(t * 2.4) * 0.18) * k; arms.R.z = -(0.35 + Math.sin(t * 2.4 + 1) * 0.18) * k;
  } else if (anim === 'jump') {
    legSwing = (o.longGarment ? 0.07 : 0.3) * k;
    arms.L.x = arms.R.x = -(o.modest ? 0.2 : 0.55) * k;
    headY *= 0.2;
  } else if (anim === 'talk') { // gestur tangan kanan di depan, kepala mengangguk pelan
    arms.R.x = -(0.5 + 0.14 * Math.sin(t * 3.1)) * k;
    headX = Math.sin(t * 4.2) * 0.045 * k;
    headY *= 0.4;
  } else if (anim === 'wave') {
    if (o.modest) { arms.R.x = -1.15 * k; arms.R.z = (-0.12 + Math.sin(t * 7) * 0.16) * k; }
    else arms.R.z = -(2.35 + Math.sin(t * 7) * 0.28) * k;
  } else if (anim === 'bow') { // menunduk hormat saat berpamitan
    lean = (o.longGarment ? 0.08 : 0.16) * k;
    headX = 0.2 * k;
    headY *= 1 - k;
  } else if (anim === 'sit') {
    headY *= 1.4;
    arms.L.x = arms.R.x = -0.55 * k;
    arms.L.y = -0.22 * k; arms.R.y = 0.22 * k;
  } else if (anim === 'salam') { // tangan kanan di depan dada, sedikit menunduk
    arms.R.x = -(o.modest ? 0.85 : 0.95) * k; arms.R.y = 0.62 * k;
    headX = 0.12 * k; lean = 0.04 * k; headY *= 0.2;
  } else if (anim === 'sapa') { // tangan terbuka ke depan
    arms.R.x = -(o.modest ? 1.0 : 1.35) * k; arms.R.y = (-0.15 + Math.sin(t * 5) * 0.1) * k;
    headX = Math.sin(t * 5) * 0.05 * k; headY *= 0.2;
  } else if (anim === 'hormat') {
    lean = (o.longGarment ? 0.12 : 0.24) * k; headX = 0.18 * k; headY *= 0.1;
  } else if (anim === 'tepuk') {
    const open = (0.5 + 0.5 * Math.sin(t * 13)) * 0.3;
    arms.L.x = arms.R.x = -(o.modest ? 0.95 : 1.2) * k;
    arms.L.y = -(0.5 - open) * k; arms.R.y = (0.5 - open) * k;
    headY *= 0.3;
  } else if (anim === 'pikir') {
    arms.R.x = -1.05 * k; arms.R.y = 0.55 * k;
    headZ = 0.14 * k; headX = -0.1 * k; headY = 0.22 * k;
  } else if (anim === 'tawa') {
    const shake = Math.sin(t * 15);
    bob = Math.abs(shake) * 0.014 * k; lean = -0.07 * k; headX = (-0.17 + shake * 0.05) * k;
    arms.L.x = arms.R.x = -0.45 * k; arms.L.y = -0.35 * k; arms.R.y = 0.35 * k;
  } else if (anim === 'senang') {
    const hop = Math.abs(Math.sin(t * 6));
    bob = hop * (o.longGarment ? 0.04 : 0.07) * k;
    arms.L.x = arms.R.x = -(o.modest ? 0.7 : 1.0) * k * (0.6 + 0.4 * hop);
    arms.L.z = 0.35 * k; arms.R.z = -0.35 * k;
  } else if (anim === 'sedih') {
    lean = 0.1 * k; headX = 0.34 * k; headY = Math.sin(t * 1.4) * 0.12 * k;
    bob = -0.012 * k;
  } else if (anim === 'menang') {
    if (o.modest) { arms.L.x = arms.R.x = -1.45 * k; arms.L.z = 0.2 * k; arms.R.z = -0.2 * k; }
    else { arms.L.z = (2.55 + Math.sin(t * 8) * 0.12) * k; arms.R.z = -(2.55 + Math.sin(t * 8) * 0.12) * k; }
    bob = Math.abs(Math.sin(t * 4)) * 0.025 * k; headX = -0.08 * k;
  }

  const torso = mul(translate(0, bob, 0), around('torso', mul(rotate('x', lean), scale(1, 1, 1 + 0.008 * breath))));
  const arm = (n: 'armL' | 'armR', a: { x: number; y: number; z: number }) =>
    mul(torso, around(n, mul(rotate('z', a.z), mul(rotate('y', a.y), rotate('x', a.x)))));
  return {
    root: identity(),
    torso,
    head: mul(torso, around('head', mul(rotate('y', headY), mul(rotate('x', headX), rotate('z', headZ))))),
    armL: arm('armL', arms.L),
    armR: arm('armR', arms.R),
    legL: around('legL', rotate('x', legSwing)),
    legR: around('legR', rotate('x', -legSwing)),
  };
}
