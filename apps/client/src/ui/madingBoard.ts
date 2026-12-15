// Mading: tampilan demo (slideshow) layar penuh. Papan fotonya sendiri digambar sebagai tekstur di dunia 3D (signTexture.ts).
import { EMPTY_TEXT, MADING_SLOTS, filledSlots, linkHost, nextFilled, photoUrl, type MadingSlot } from '../world/mading.ts';
import { button, el } from './dom.ts';

export type MadingState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; slots: MadingSlot[] };
export const SLIDE_MS = 4000;

const emptySlots = (): MadingSlot[] => Array.from({ length: MADING_SLOTS }, () => ({ file: null, title: '', caption: '', link: null }));

/** Gambar dengan pesan jujur bila berkasnya tidak ada. */
function photo(slot: MadingSlot, cls: string): HTMLElement {
  if (!slot.file) return el('div', { class: `${cls} empty` }, EMPTY_TEXT);
  const box = el('div', { class: cls });
  const img = el('img', { src: photoUrl(slot.file), alt: slot.title || slot.file, loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => box.replaceChildren(el('span', { class: 'mading-missing' }, `Berkas foto tidak ditemukan (${slot.file})`)));
  box.append(img);
  return box;
}

export function createMadingUi() {
  let state: MadingState = { kind: 'loading' };
  const slotsOf = () => (state.kind === 'ready' ? state.slots : emptySlots());

  const stage = el('div', { class: 'mading-stage' });
  stage.addEventListener('click', () => openLink(slotsOf()[current]?.link ?? null));
  const caption = el('p', { class: 'mading-caption', 'aria-live': 'polite' });
  const thumbs = el('ol', { class: 'mading-thumbs' });
  const prev = button('◀', 'chip', () => go(-1), { 'aria-label': 'Foto sebelumnya' });
  const next = button('▶', 'chip', () => go(1), { 'aria-label': 'Foto berikutnya' });
  const play = button('Jeda', 'chip', () => setPlaying(!playing));
  // Tombol Putar: langsung membuka link foto yang sedang tampil di tab baru.
  const open = button('▶ Putar', 'btn btn-gold mading-play', () => openLink(slotsOf()[current]?.link ?? null));
  open.hidden = true;
  const close = button('Tutup', 'btn btn-gold', () => api.close());
  const modal = el('section', { class: 'mading-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Demo Mading' },
    el('div', { class: 'mading-sheet' }, el('h2', {}, 'Mading'), stage, caption,
      open, el('div', { class: 'mading-controls' }, prev, play, next), thumbs, close));
  modal.hidden = true;
  modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.close(); });
  modal.addEventListener('click', (e) => { if (e.target === modal) api.close(); });

  let current = 0, playing = true, timer: ReturnType<typeof setInterval> | undefined;

  function openLink(link: string | null) {
    if (!link) return;
    setPlaying(false);
    window.open(link, '_blank', 'noopener,noreferrer');
  }
  function renderSlide() {
    const slots = slotsOf(), filled = filledSlots(slots);
    const has = filled.length > 0;
    prev.disabled = next.disabled = play.disabled = filled.length < 2;
    open.hidden = true;
    if (!has) {
      stage.replaceChildren(el('div', { class: 'mading-photo big empty' }, EMPTY_TEXT));
      caption.textContent = 'Belum ada foto yang diisi di mading.';
    } else {
      const slot = slots[current] ?? slots[filled[0]!]!;
      stage.replaceChildren(photo(slot, 'mading-photo big'));
      stage.classList.toggle('has-link', Boolean(slot.link));
      const link = slot.link;
      open.hidden = !link;
      if (link) open.textContent = `▶ Putar · ${linkHost(link)}`;
      caption.textContent = [`Foto ${current + 1} dari ${MADING_SLOTS}`, slot.title, slot.caption].filter(Boolean).join(' — ');
    }
    thumbs.replaceChildren(...slots.map((s, i) => {
      const b = button('', i === current && has ? 'thumb current' : 'thumb', () => { current = i; setPlaying(false); renderSlide(); },
        { 'aria-label': s.file ? `Foto ${i + 1}: ${s.title || s.file}` : `Foto ${i + 1}: ${EMPTY_TEXT}` });
      b.append(photo(s, 'mading-photo tiny'));
      return el('li', {}, b);
    }));
  }
  function go(step: 1 | -1) {
    const to = nextFilled(slotsOf(), current, step);
    if (to !== null) { current = to; renderSlide(); }
  }
  function setPlaying(on: boolean) {
    playing = on && filledSlots(slotsOf()).length > 1;
    play.textContent = playing ? 'Jeda' : 'Geser otomatis';
    clearInterval(timer);
    if (playing) timer = setInterval(() => go(1), SLIDE_MS);
  }

  const api = {
    elements: [modal] as HTMLElement[],
    set(next: MadingState) { state = next; if (!modal.hidden) renderSlide(); },
    /** Demo dimulai dari foto terisi pertama dan berjalan otomatis (bisa dijeda). */
    open() {
      const filled = filledSlots(slotsOf());
      current = filled[0] ?? 0;
      modal.hidden = false;
      renderSlide(); setPlaying(true); close.focus();
    },
    close() { modal.hidden = true; clearInterval(timer); },
    isOpen: () => !modal.hidden,
    dispose() { clearInterval(timer); },
    state: () => state,
  };
  return api;
}