// Kontrol: keyboard + mouse di PC, joystick + tombol sentuh di HP. Keduanya bisa dipakai sekaligus.
import { button, el } from '../ui/dom.ts';
import type { Input } from './physics.ts';

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const JOY_RADIUS = 52;

export function createControls(deps: { surface: HTMLElement; onLook(dYaw: number, dPitch: number): void; onZoom(delta: number): void }) {
  const keys = new Set<string>();
  let stickX = 0, stickY = 0, runToggle = false, jumpQueued = false, flyHold = 0;
  let stickPointer: number | null = null;
  let look: { id: number; x: number; y: number } | null = null;

  const knob = el('i', {});
  const joystick = el('div', { class: 'joystick', role: 'group', 'aria-label': 'Joystick gerak' }, knob);
  const run = button('Lari', 'pad-button pad-run', () => { runToggle = !runToggle; run.setAttribute('aria-pressed', String(runToggle)); });
  run.setAttribute('aria-pressed', 'false');
  const jump = el('button', { type: 'button', class: 'pad-button pad-jump' }, 'Lompat');
  jump.addEventListener('pointerdown', (e) => { e.preventDefault(); jumpQueued = true; });
  jump.addEventListener('click', (e) => { if (e.detail === 0) jumpQueued = true; }); // lewat keyboard
  const element = el('div', { class: 'pad' }, joystick, el('div', { class: 'pad-actions' }, run, jump));

  function moveStick(e: PointerEvent) {
    const r = joystick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > JOY_RADIUS) { dx *= JOY_RADIUS / d; dy *= JOY_RADIUS / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const dead = d < 8;
    stickX = dead ? 0 : dx / JOY_RADIUS; stickY = dead ? 0 : -dy / JOY_RADIUS;
  }
  function releaseStick() { stickPointer = null; stickX = stickY = 0; knob.style.transform = ''; }
  joystick.addEventListener('pointerdown', (e) => { e.preventDefault(); stickPointer = e.pointerId; joystick.setPointerCapture(e.pointerId); moveStick(e); });
  joystick.addEventListener('pointermove', (e) => { if (e.pointerId === stickPointer) moveStick(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    joystick.addEventListener(type, (e) => { if (e.pointerId === stickPointer) releaseStick(); });
  }

  // Geser di area dunia untuk memutar kamera; jari kedua tidak mengganggu joystick.
  // Dua jari di area dunia: cubit untuk zoom kamera (jari pertama berhenti memutar).
  const fingers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
  deps.surface.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) { pinchDist = spread(); deps.surface.setPointerCapture(e.pointerId); return; }
    }
    if (look) return;
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    deps.surface.setPointerCapture(e.pointerId);
  });
  deps.surface.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (f) { f.x = e.clientX; f.y = e.clientY; }
    if (fingers.size === 2) { const d = spread(); deps.onZoom((pinchDist - d) * 0.025); pinchDist = d; return; }
    if (!look || e.pointerId !== look.id) return;
    deps.onLook(-(e.clientX - look.x) * 0.0055, (e.clientY - look.y) * 0.004);
    look.x = e.clientX; look.y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    deps.surface.addEventListener(type, (e) => { fingers.delete(e.pointerId); if (look && e.pointerId === look.id) look = null; });
  }
  deps.surface.addEventListener('wheel', (e) => { e.preventDefault(); deps.onZoom(Math.sign(e.deltaY) * 0.7); }, { passive: false });

  const onKeyDown = (e: KeyboardEvent) => {
    // Sedang mengetik chat atau memilih alasan laporan: tombol bukan perintah gerak.
    if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.code in MOVE || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyC') {
      keys.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    } else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      keys.add('Space');
      if (!e.repeat) jumpQueued = true;
    }
  };
  const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.code); };
  /** Pindah tab/jendela: lepaskan semua agar karakter tidak berjalan terus. */
  const releaseAll = () => { keys.clear(); jumpQueued = false; look = null; releaseStick(); };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);
  const onFocus = (e: FocusEvent) => { if (e.target instanceof HTMLInputElement) releaseAll(); };
  document.addEventListener('focusin', onFocus);

  return {
    element,
    setFlyHold(axis: number) { flyHold = axis; },
    read(): Input {
      let moveX = stickX, moveY = stickY;
      for (const code of keys) { const m = MOVE[code]; if (m) { moveX += m[0]; moveY += m[1]; } }
      const jumped = jumpQueued;
      jumpQueued = false;
      return {
        moveX: Math.max(-1, Math.min(1, moveX)), moveY: Math.max(-1, Math.min(1, moveY)),
        run: runToggle || keys.has('ShiftLeft') || keys.has('ShiftRight'), jump: jumped,
        fly: Math.max(-1, Math.min(1, (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0) + flyHold)),
      };
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', releaseAll);
      document.removeEventListener('focusin', onFocus);
    },
  };
}
