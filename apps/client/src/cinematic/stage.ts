// Merender satu Frame cinematic.
import type { Node, Part } from '../character/buildCharacter.ts';
import type { Customization } from '../character/catalog.ts';
import { pose } from '../character/pose.ts';
import { createEngine, type GpuMesh } from '../studio/engine.ts';
import { identity, lookAt, mul, ortho, perspective, rotate, scale, translate, type Mat4 } from '../studio/math.ts';
import { buildCast } from './cast.ts';
import { carBody, carDoor, carWheel, environment, type Piece } from './models.ts';
import { SEAT_CLIP_Y, type Frame, type Who } from './timeline.ts';

export interface CinematicStage { canvas: HTMLCanvasElement; render(frame: Frame, time: number): void; dispose(): void; }

const FOG = [0.86, 0.8, 0.72];
const SUN = (() => { const v = [0.52, 0.72, -0.46]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
const RIM = [-0.7, 0.25, 0.66];
const DOORS: { side: 1 | -1; hingeZ: number; length: number }[] = [
  { side: 1, hingeZ: 0.95, length: 1.12 }, { side: -1, hingeZ: 0.95, length: 1.12 },
  { side: 1, hingeZ: -0.28, length: 1.1 }, { side: -1, hingeZ: -0.28, length: 1.1 },
];

export function createCinematicStage(player: Customization): CinematicStage | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'cinema-canvas';
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;
  const engine = createEngine(gl);

  const load = (pieces: Piece[]) => pieces.map((p) => engine.upload(p.mesh, p.color, p.surface, 0, 'root'));
  const world = load(environment());
  const body = load(carBody());
  const wheel = load(carWheel());
  const doors = DOORS.map((d) => ({ ...d, meshes: load(carDoor(d.side, d.length)) }));
  const cast = buildCast(player);
  const loadParts = (parts: Part[]) => parts.map((p) => engine.upload(p.mesh, p.color, p.surface, p.pattern === 'plaid' ? 1 : 0, p.node));
  const actors = (Object.keys(cast) as Who[]).map((who) => ({
    who, meshes: loadParts(cast[who].parts),
    longGarment: cast[who].look.gender === 'akhwat' || cast[who].look.outfit.bottom === 'sarung',
    modest: cast[who].look.gender === 'akhwat',
  }));

  function render(frame: Frame, time: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { eye, target, fov } = frame.camera;
    const aspect = w / h;
    // Layar tegak: perlebar sudut pandang agar adegan tidak terpotong.
    const verticalFov = aspect >= 1.5 ? fov : 2 * Math.atan((Math.tan(fov / 2) * 1.5) / Math.max(aspect, 0.55));
    const viewProj = mul(perspective(verticalFov, aspect, 0.25, 600), lookAt(eye, target));
    const lightViewProj = mul(ortho(24, 1, 110), lookAt(target.map((v, i) => v + SUN[i]! * 55), target));

    const car = mul(translate(frame.car.x, 0, frame.car.z), rotate('y', frame.car.heading));
    const objects: { meshes: GpuMesh[]; matrix: (n: Node) => Mat4; clip: number }[] = [
      { meshes: world, matrix: () => identity(), clip: -1000 },
      { meshes: body, matrix: () => car, clip: -1000 },
    ];
    for (const x of [-0.9, 0.9]) for (const z of [-1.42, 1.42]) {
      const m = mul(car, mul(translate(x, 0.38, z), rotate('x', frame.car.rolled / 0.37)));
      objects.push({ meshes: wheel, matrix: () => m, clip: -1000 });
    }
    for (const d of doors) {
      const m = mul(car, mul(translate(d.side * 0.955, 0, d.hingeZ), rotate('y', -d.side * frame.car.door * 1.05)));
      objects.push({ meshes: d.meshes, matrix: () => m, clip: -1000 });
    }
    for (const a of actors) {
      const s = frame.actors[a.who];
      if (!s.visible) continue;
      const joints = pose(s.anim, time + a.who.length * 1.7, { amount: s.amount, distance: s.distance, longGarment: a.longGarment, modest: a.modest });
      const base = mul(translate(s.x, s.y, s.z), mul(rotate('y', s.yaw), scale(s.scale, s.scale, s.scale)));
      const posed = new Map<Node, Mat4>();
      // Saat duduk, kaki tidak digambar dan bagian di bawah bodi mobil dipotong.
      const meshes = s.seated ? a.meshes.filter((m) => m.node !== 'legL' && m.node !== 'legR' && m.node !== 'root') : a.meshes;
      objects.push({
        meshes, clip: s.seated ? SEAT_CLIP_Y : -1000,
        matrix: (n) => posed.get(n) ?? posed.set(n, mul(base, joints[n])).get(n)!,
      });
    }

    engine.beginShadow(lightViewProj);
    for (const o of objects) engine.draw(o.meshes, o.matrix, false);
    engine.beginColor({ width: w, height: h, viewProj, lightViewProj, eye, key: SUN, rim: RIM, fog: 0.0065, fogColor: FOG });
    for (const o of objects) { engine.setClip(o.clip); engine.draw(o.meshes, o.matrix, true); }
    canvas.dataset.ready = 'true';
  }

  return {
    canvas, render,
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); },
  };
}
