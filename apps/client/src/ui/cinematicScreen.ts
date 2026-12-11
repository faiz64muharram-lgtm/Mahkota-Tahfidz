// Layar cinematic: memutar timeline, teks dialog, suara, dan tombol Lewati.
import type { Customization } from '../character/catalog.ts';
import { createCinematicAudio } from '../cinematic/audio.ts';
import { createCinematicStage, type CinematicStage } from '../cinematic/stage.ts';
import { CUTS, DURATION, SCENES, sample } from '../cinematic/timeline.ts';
import { button, el } from './dom.ts';
import type { Screen } from './gameScreens.ts';

const PLAYBACK_RATE = 1;
export type CinematicOutcome = 'finished' | 'skipped' | 'unsupported';

export function showCinematic(root: HTMLElement, options: {
  character: Customization;
  endLabel: string;
  onDone(outcome: CinematicOutcome): void;
}): Screen {
  let stage: CinematicStage | null = null;
  try { stage = createCinematicStage(options.character); } catch (error) { console.warn('Cinematic gagal dimuat:', error); }
  let stopped = false;
  if (!stage) {
    queueMicrotask(() => { if (!stopped) options.onDone('unsupported'); });
    return { destroy() { stopped = true; }, isDirty: () => false };
  }
  const view = stage;
  const audio = createCinematicAudio();
  let raf = 0, time = 0, previous: number | null = null, muted = false;

  const title = el('p', { class: 'cinema-title' });
  const speaker = el('b', {});
  const text = el('span', {});
  const subtitle = el('p', { class: 'cinema-subtitle', 'aria-live': 'polite' }, speaker, text);
  const fade = el('div', { class: 'cinema-fade', 'aria-hidden': 'true' });
  const progress = el('i', {});
  const sound = button('Suara: nyala', 'chip', () => {
    if (audio?.blocked()) { audio.resume(); return; }
    muted = !muted;
    audio?.setMuted(muted);
  });
  const skip = button('Lewati cinematic', 'chip', () => finish('skipped'));
  const end = el('div', { class: 'cinema-end' },
    el('h2', {}, 'Selamat datang di pesantren'),
    el('p', {}, 'Perjalananmu baru dimulai.'),
    button(options.endLabel, 'btn btn-gold', () => finish('finished')));
  end.hidden = true;
  const box = el('div', { class: 'screen screen-cinema' }, view.canvas, fade,
    el('div', { class: 'cinema-bar cinema-top' }, title, el('div', { class: 'cinema-buttons' }, ...(audio ? [sound] : []), skip)),
    subtitle, end, el('div', { class: 'cinema-progress', 'aria-hidden': 'true' }, progress));
  root.replaceChildren(box);

  function finish(outcome: CinematicOutcome) {
    if (stopped) return;
    destroy();
    box.classList.add('cinema-leaving');
    skip.disabled = true;
    options.onDone(outcome);
  }
  function destroy() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    audio?.dispose();
    view.dispose();
  }
  view.canvas.addEventListener('webglcontextlost', () => { if (!stopped) finish('unsupported'); });
  // Browser dapat menahan audio sampai ada sentuhan pengguna.
  box.addEventListener('pointerdown', () => { if (audio?.blocked()) audio.resume(); });
  audio?.resume();

  function frame(now: number) {
    // Tab tersembunyi menghentikan rAF; selisih dibatasi agar adegan tidak melompat.
    time = Math.min(DURATION, time + Math.min(0.5, previous === null ? 0 : (now - previous) / 1000) * PLAYBACK_RATE);
    previous = now;
    const state = sample(time);
    view.render(state, time);
    audio?.update(state, time);

    const scene = SCENES.find((s) => s.id === state.scene)!;
    if (title.dataset.scene !== String(scene.id)) { title.dataset.scene = String(scene.id); title.textContent = scene.title; }
    if (text.textContent !== (state.line?.text ?? '')) {
      speaker.textContent = state.line?.speaker ?? '';
      text.textContent = state.line?.text ?? '';
    }
    subtitle.hidden = !state.line;
    const nearCut = Math.min(...CUTS.map((c) => Math.abs(time - c)), time);
    fade.style.opacity = String(Math.max(0, 1 - nearCut / 0.45));
    progress.style.width = `${(time / DURATION) * 100}%`;
    box.dataset.time = time.toFixed(1);
    const label = audio?.blocked() ? 'Aktifkan suara' : muted ? 'Suara: mati' : 'Suara: nyala';
    if (sound.textContent !== label) sound.textContent = label;
    if (time >= DURATION && end.hidden) { end.hidden = false; skip.hidden = true; }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return { destroy, isDirty: () => false };
}
