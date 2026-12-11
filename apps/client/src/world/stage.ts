// Renderer dunia: lingkungan statis + avatar semua pemain, memakai engine WebGL2 yang sama dengan studio.
import { buildCharacter, type Node } from '../character/buildCharacter.ts';
import type { Customization } from '../character/catalog.ts';
import { pose, type Anim } from '../character/pose.ts';
import { buildSeatedLap, SEATED_DROP } from '../character/seated.ts';
import { createEngine, type GpuMesh } from '../studio/engine.ts';
import { identity, lookAt, mul, ortho, perspective, rotate, translate, type Mat4 } from '../studio/math.ts';
import { ARENAS } from '../arena/layout.ts';
import { buildPet, isPetId, type PetId } from '../character/petModels.ts';
import { petFollow, type PetState } from './pets.ts';
import { auraMeshes } from './arenaModels.ts';
import { worldPieces } from './models.ts';
import { signs, type SignId } from './signModels.ts';
import { selectVisible, project, VIEW_RANGE } from './visibility.ts';

const FOG = [0.8, 0.84, 0.86];
const SUN = (() => { const v = [0.42, 0.78, -0.46]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
const RIM = [-0.7, 0.25, 0.66];
const SHADOW_RANGE = 18;

/** Semua yang dibutuhkan untuk menggambar satu pemain. */
export interface ActorView {
  id: string; look: Customization;
  x: number; y: number; z: number; yaw: number; distance: number;
  anim: Anim; seatY: number | null;
  /** Pet yang menemani (id), null/undefined = tanpa pet. */
  pet?: string | null;
}

export function createWorldStage(look: Customization) {
  const canvas = document.createElement('canvas');
  canvas.className = 'world-canvas';
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;
  const engine = createEngine(gl);
  const world = worldPieces().map((p) => engine.upload(p.mesh, p.color, p.surface, 0, 'root'));
  const signList = signs();
  const signMeshes = signList.map((sg) => ({ id: sg.id, width: sg.width, height: sg.height, mesh: engine.uploadSign(sg.mesh, sg.rect) }));
  const aura = auraMeshes();
  const ring = engine.upload(aura.ring, '#7fd9a6', 'cloth', 4, 'root');
  const sparks = engine.upload(aura.sparks, '#d9ffe4', 'cloth', 4, 'root');

  interface Model { key: string; look: Customization; standing: GpuMesh[]; upper: GpuMesh[]; lap: GpuMesh[]; }
  const models = new Map<string, Model>();
  function createModel(l: Customization, key: string): Model {
    const parts = buildCharacter(l);
    const meshes = parts.map((p) => engine.upload(p.mesh, p.color, p.surface, p.pattern === 'plaid' ? 1 : 0, p.node));
    return {
      key, look: l, standing: meshes,
      // Saat duduk, kaki dan bagian bawah diganti pangkuan.
      upper: meshes.filter((m) => m.node !== 'root' && m.node !== 'legL' && m.node !== 'legR'),
      lap: buildSeatedLap(l).map((p) => engine.upload(p.mesh, p.color, p.surface, 0, p.node)),
    };
  }
  const freeModel = (m: Model) => { engine.free(m.standing); engine.free(m.lap); };
  const self = createModel(look, '');
  function modelFor(actor: ActorView): Model {
    const key = JSON.stringify(actor.look);
    let model = models.get(actor.id);
    if (model && model.key !== key) { freeModel(model); model = undefined; }
    if (!model) { model = createModel(actor.look, key); models.set(actor.id, model); }
    return model;
  }

  // Pet: model dibuat sekali per jenis, posisi mengikuti pemiliknya dengan halus.
  const petModels = new Map<PetId, GpuMesh[]>();
  const petStates = new Map<string, PetState>();
  let petClock = 0;
  const petMeshes = (id: PetId) => {
    let m = petModels.get(id);
    if (!m) { m = buildPet(id).map((p) => engine.upload(p.mesh, p.color, p.surface, 0, 'root')); petModels.set(id, m); }
    return m;
  };

  let lastViewProj: Mat4 = identity();
  let renderScale = 1;

  function render(me: ActorView, others: ActorView[], camera: { eye: number[]; target: number[] }, time: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25) * renderScale;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const aspect = w / h;
    // Layar tegak: sudut pandang vertikal diperlebar agar sekitar tetap terlihat.
    const fov = aspect >= 1.3 ? 0.92 : Math.min(1.3, 0.92 + (1.3 - aspect) * 0.4);
    const viewProj = mul(perspective(fov, aspect, 0.2, 500), lookAt(camera.eye, camera.target));
    lastViewProj = viewProj;
    // Bayangan hanya di sekitar pemain agar tetap tajam.
    const center = [me.x, 0, me.z];
    const lightViewProj = mul(ortho(22, 1, 110), lookAt(center.map((v, i) => v + SUN[i]! * 55), center));

    // Hanya pemain terdekat yang digambar; model pemain yang sudah pergi dibuang.
    const visible = selectVisible(me, others);
    const present = new Set(others.map((a) => a.id));
    for (const [id, model] of models) if (!present.has(id)) { freeModel(model); models.delete(id); }

    const drawn = [{ actor: me, model: self }, ...visible.map((actor) => ({ actor, model: modelFor(actor) }))].map(({ actor, model }) => {
      const seated = actor.seatY !== null;
      const joints = pose(actor.anim, time, {
        distance: actor.distance, modest: actor.look.gender === 'akhwat',
        longGarment: actor.look.gender === 'akhwat' || actor.look.outfit.bottom === 'sarung',
      });
      const place = (y: number) => mul(translate(actor.x, y, actor.z), rotate('y', actor.yaw));
      const base = place(seated ? actor.seatY! - SEATED_DROP : actor.y);
      const lapMatrix = seated ? place(actor.seatY!) : base;
      const posed = new Map<Node, Mat4>();
      return {
        actor, seatY: actor.seatY, model, lapMatrix,
        meshes: seated ? model.upper : model.standing,
        matrix: (n: Node) => posed.get(n) ?? posed.set(n, mul(base, joints[n])).get(n)!,
        shadow: Math.hypot(actor.x - me.x, actor.z - me.z) < SHADOW_RANGE,
      };
    });
    const still = identity();
    // Pet pemain yang terlihat (dan pemain sendiri).
    const dtPet = Math.min(0.25, Math.max(0, time - petClock)); petClock = time;
    const petDraws = drawn.flatMap((d) => {
      const a = d.actor;
      if (!isPetId(a.pet)) { petStates.delete(a.id); return []; }
      const next = petFollow(petStates.get(a.id), { x: a.x, z: a.z, yaw: a.yaw }, dtPet, time);
      petStates.set(a.id, next);
      const y = a.seatY ?? a.y;
      return [{ meshes: petMeshes(a.pet), matrix: mul(translate(next.x, y + next.bob, next.z), rotate('y', next.yaw)) }];
    });
    for (const id of petStates.keys()) if (!drawn.some((d) => d.actor.id === id)) petStates.delete(id);

    engine.beginShadow(lightViewProj);
    engine.draw(world, () => still, false);
    for (const d of drawn) if (d.shadow) {
      engine.draw(d.meshes, d.matrix, false);
      if (d.seatY !== null) engine.draw(d.model.lap, () => d.lapMatrix, false);
    }
    for (const p of petDraws) engine.draw(p.meshes, () => p.matrix, false);
    engine.beginColor({ width: w, height: h, viewProj, lightViewProj, eye: camera.eye, key: SUN, rim: RIM, fog: 0.006, fogColor: FOG });
    engine.draw(world, () => still, true);
    engine.draw(signMeshes.map((m) => m.mesh), () => still, true);
    for (const d of drawn) {
      if (d.seatY !== null) {
        engine.draw(d.model.lap, () => d.lapMatrix, true);
        engine.setClip(d.seatY); // potong bagian pakaian di bawah alas duduk
      }
      engine.draw(d.meshes, d.matrix, true);
      if (d.seatY !== null) engine.setClip(-1000);
    }
    for (const p of petDraws) engine.draw(p.meshes, () => p.matrix, true);
    // Aura arena digambar terakhir karena tembus pandang.
    for (const a of ARENAS) {
      if (Math.hypot(a.x - me.x, a.z - me.z) > VIEW_RANGE) continue;
      engine.drawGlow(ring, translate(a.x, 0, a.z), 0.3 + 0.07 * Math.sin(time * 1.6 + a.id));
      for (const k of [0, 0.5]) {
        const phase = (time * 0.16 + k + a.id * 0.13) % 1;
        engine.drawGlow(sparks, translate(a.x, phase * 0.7, a.z), 0.9 * Math.sin(phase * Math.PI));
      }
    }
    canvas.dataset.ready = 'true';
    canvas.dataset.avatars = String(drawn.length);
    canvas.dataset.pets = String(petDraws.length);
  }

  return {
    canvas, render,
    /** Skala resolusi render (1 = penuh); dipakai kualitas adaptif. */
    setRenderScale(v: number) { renderScale = Math.max(0.4, Math.min(1, v)); },
    /** Ukuran canvas yang pas untuk papan, dan pengunggah gambarnya ke tekstur papan itu. */
    signSize: (id: SignId) => { const m = signMeshes.find((x) => x.id === id)!; return { width: m.width, height: m.height }; },
    setSign(id: SignId, source: TexImageSource) { const m = signMeshes.find((x) => x.id === id); if (m) engine.setSignImage(m.mesh, source); },
    /** Posisi layar (piksel CSS) sebuah titik dunia, atau null bila di luar pandangan. */
    project: (x: number, y: number, z: number) => project(lastViewProj, [x, y, z], canvas.clientWidth, canvas.clientHeight),
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); },
  };
}
