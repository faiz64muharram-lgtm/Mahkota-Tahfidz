// Studio karakter WebGL2: pencahayaan 3 titik, bayangan lembut, orbit 360°, animasi idle.
import type { Node, Part, Surface } from '../character/buildCharacter.ts';
import { pose } from '../character/pose.ts';
import { createEngine, type GpuMesh } from './engine.ts';
import { ellipsoid, loft, tube, type Mesh } from './geometry.ts';
import { identity, lookAt, mul, ortho, perspective, scale, translate } from './math.ts';

export interface Actor { parts: Part[]; x: number; }
export interface Studio {
  canvas: HTMLCanvasElement;
  setActors(actors: Actor[]): void;
  /** Sudut dalam radian; 0 = depan. */
  setView(yaw: number): void;
  setFocus(focus: 'full' | 'head'): void;
  setActive(active: boolean): void;
  getYaw(): number;
}

function studioSet(): { mesh: Mesh; color: string; surface: Surface; kind: number }[] {
  const set: { mesh: Mesh; color: string; surface: Surface; kind: number }[] = [
    { mesh: loft([[-0.16, 2.35, 2.35], [-0.02, 2.35, 2.35], [-0.004, 2.28, 2.28], [-0.002, 0, 0]], { seg: 96 }), color: '#153a30', surface: 'cloth', kind: 2 },
  ];
  const R = 2.75, N = 10;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2, b = ((i + 1.5) / N) * Math.PI * 2, m = (a + b) / 2;
    const at = (t: number, y: number, r: number, k = R): [number, number, number, number] => [Math.sin(t) * k, y, Math.cos(t) * k, r];
    set.push({ mesh: tube([at(a, -0.1, 0.075), at(a, 1.55, 0.065)], 14), color: '#d9ccb0', surface: 'leather', kind: 3 });
    set.push({ mesh: ellipsoid([Math.sin(a) * R, 1.6, Math.cos(a) * R], [0.11, 0.065, 0.11], 16), color: '#c59d50', surface: 'gold', kind: 3 });
    for (const [from, to] of [[a, b], [b, a]] as const) {
      set.push({ mesh: tube([at(from, 1.6, 0.045), at(from + (to - from) * 0.07, 1.99, 0.045), at(from + (to - from) * 0.27, 2.24, 0.045), at(m, 2.42, 0.045)], 10), color: '#d9ccb0', surface: 'leather', kind: 3 });
    }
  }
  return set;
}

export function createStudio(): Studio | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'studio-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Pratinjau karakter 3D. Geser atau tekan panah untuk memutar.');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;

  let engine: ReturnType<typeof createEngine>;
  let setMeshes: GpuMesh[] = [];
  let actors: { x: number; meshes: GpuMesh[] }[] = [];
  let source: Actor[] = [];

  function uploadActors() {
    actors.forEach((a) => engine.free(a.meshes));
    actors = source.map((a) => ({ x: a.x, meshes: a.parts.map((p) => engine.upload(p.mesh, p.color, p.surface, p.pattern === 'plaid' ? 1 : 0, p.node)) }));
  }
  function init() {
    engine = createEngine(gl);
    setMeshes = studioSet().map((m) => engine.upload(m.mesh, m.color, m.surface, m.kind, 'root'));
    actors = [];
    uploadActors();
  }
  init();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yaw = 0.25, targetYaw = 0.25, pitch = 0.08, targetPitch = 0.08, zoom = 1, focus: 'full' | 'head' = 'full';
  let lookY = 0.93, halfH = 1.02, changedAt = -1e9, raf = 0, active = false;

  const pointers = new Map<number, { x: number; y: number }>();
  const pinch = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  canvas.addEventListener('pointermove', (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const before = pointers.size === 2 ? pinch() : 0;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { zoom = clamp(zoom * (before / Math.max(1, pinch())), 0.65, 1.35); return; }
    targetYaw -= (e.clientX - old.x) * 0.011;
    targetPitch = clamp(targetPitch + (e.clientY - old.y) * 0.004, -0.12, 0.5);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom = clamp(zoom + e.deltaY * 0.001, 0.65, 1.35); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') targetYaw += 0.3; else if (e.key === 'ArrowRight') targetYaw -= 0.3; else return;
    e.preventDefault();
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => { init(); if (active) loop(); });

  function frame(ms: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ease = reduced ? 1 : 0.14;
    yaw += (targetYaw - yaw) * ease; pitch += (targetPitch - pitch) * ease;
    lookY += ((focus === 'head' ? 1.43 : 0.93) - lookY) * ease;
    halfH += ((focus === 'head' ? 0.42 : 1.02) - halfH) * ease;

    const aspect = w / h, fov = 0.52;
    const halfW = Math.max(focus === 'head' ? 0.34 : 0.48, ...source.map((a) => Math.abs(a.x) + 0.48));
    const dist = (Math.max(halfH, halfW / aspect) / Math.tan(fov / 2)) * zoom;
    const eye = [Math.sin(yaw) * Math.cos(pitch) * dist, lookY + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist];
    const viewProj = mul(perspective(fov, aspect, 0.1, 40), lookAt(eye, [0, lookY, 0]));
    // Lampu ikut kamera: karakter selalu terang dari sudut mana pun.
    const dir = (a: number, y: number) => { const v = [Math.sin(yaw + a), y, Math.cos(yaw + a)]; const l = Math.hypot(...v); return v.map((x) => x / l); };
    const key = dir(0.65, 1.05), rimDir = dir(Math.PI - 0.8, 0.35);
    const lightVP = mul(ortho(1.6, 0.1, 10), lookAt([key[0]! * 5, key[1]! * 5 + 0.9, key[2]! * 5], [0, 0.9, 0]));

    const t = reduced ? 0 : ms / 1000;
    const since = (ms - changedAt) / 320;
    const pop = !reduced && since >= 0 && since < 1 ? 1 + Math.sin(since * Math.PI) * 0.018 : 1;
    const matrices = (x: number, i: number) => {
      const p = pose('idle', t + i * 1.3), base = mul(translate(x, 0, 0), scale(pop, pop, pop));
      return (n: Node) => mul(base, p[n]);
    };
    const posed = actors.map((a, i) => matrices(a.x, i));

    engine.beginShadow(lightVP);
    actors.forEach((a, i) => engine.draw(a.meshes, posed[i]!, false));
    engine.beginColor({ width: w, height: h, viewProj, lightViewProj: lightVP, eye, key, rim: rimDir });
    engine.draw(setMeshes, () => identity(), true);
    actors.forEach((a, i) => engine.draw(a.meshes, posed[i]!, true));
    canvas.dataset.ready = 'true';
  }
  function loop() { raf = requestAnimationFrame((ms) => { frame(ms); if (active) loop(); }); }

  return {
    canvas,
    setActors(next) { source = next; uploadActors(); changedAt = performance.now(); },
    setView(next) { // ambil putaran terpendek
      targetYaw = yaw + Math.atan2(Math.sin(next - yaw), Math.cos(next - yaw));
      targetPitch = 0.08;
    },
    setFocus(next) { focus = next; zoom = 1; },
    setActive(next) {
      if (active === next) return;
      active = next;
      cancelAnimationFrame(raf);
      if (active) loop();
    },
    getYaw: () => yaw,
  };
}
