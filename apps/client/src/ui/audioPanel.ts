import { el, button } from './dom.ts';
import type { Music, PlayerState } from '../audio/music.ts';
import type { AudioSettings } from '../audio/settings.ts';

/** Tombol suara + panel: murottal (Play/Pause/Stop/Volume/Playlist/Loop/Mute) dan efek suara. Tidak ada yang diputar otomatis. */
export function createAudioPanel(deps: {
  murottal: Music;
  settings: () => AudioSettings;
  onSfx(next: { sfxOn?: boolean; sfxVolume?: number }): void;
  onClick(): void;
}) {
  const { murottal } = deps;
  const status = el('p', { class: 'audio-status', role: 'status' });
  const list = el('ol', { class: 'audio-list' });
  const menu = el('div', { class: 'audio-menu', role: 'radiogroup', 'aria-label': 'Pilih musik' });
  const playBtn = button('Putar', 'chip audio-play', () => { deps.onClick(); void murottal.toggle(); });
  const stopBtn = button('Stop', 'chip', () => { deps.onClick(); murottal.stop(); });
  const prevBtn = button('◀', 'chip', () => { deps.onClick(); void murottal.previous(); }, { 'aria-label': 'Sebelumnya' });
  const nextBtn = button('▶', 'chip', () => { deps.onClick(); void murottal.next(); }, { 'aria-label': 'Berikutnya' });
  const muteBtn = button('Bisukan', 'chip', () => murottal.setMuted(!murottal.state().muted));
  const loopBtn = button('', 'chip', () => {
    const order = ['off', 'all', 'one'] as const;
    murottal.setLoop(order[(order.indexOf(murottal.state().loop) + 1) % 3]!);
  });
  const volume = el('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Volume musik' });
  volume.addEventListener('input', () => murottal.setVolume(Number(volume.value) / 100));
  const sfxVolume = el('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Volume efek suara' });
  sfxVolume.addEventListener('input', () => deps.onSfx({ sfxVolume: Number(sfxVolume.value) / 100 }));
  const sfxOn = el('input', { type: 'checkbox', id: 'sfx-on' });
  sfxOn.addEventListener('change', () => deps.onSfx({ sfxOn: sfxOn.checked }));
  const s0 = deps.settings();
  sfxVolume.value = String(Math.round(s0.sfxVolume * 100));
  sfxOn.checked = s0.sfxOn;

  const panel = el('section', { class: 'audio-panel', role: 'dialog', 'aria-label': 'Suara' },
    el('h2', {}, 'Suara'),
    el('h3', {}, 'Musik'), menu, status,
    el('div', { class: 'audio-row' }, prevBtn, playBtn, stopBtn, nextBtn),
    el('label', {}, 'Volume ', volume),
    el('div', { class: 'audio-row' }, muteBtn, loopBtn),
    list,
    el('h3', {}, 'Efek suara'),
    el('label', {}, sfxOn, ' Aktif'),
    el('label', {}, 'Volume ', sfxVolume),
    button('Tutup', 'chip', () => toggle(false)));
  panel.hidden = true;
  const toggleBtn = button('Suara', 'chip audio-toggle', () => { deps.onClick(); toggle(Boolean(panel.hidden)); }, { 'aria-expanded': 'false' });
  function toggle(open: boolean) { panel.hidden = !open; toggleBtn.setAttribute('aria-expanded', String(open)); }

  const LOOP = { off: 'Ulang: mati', all: 'Ulang: semua', one: 'Ulang: satu' } as const;
  function render(s: PlayerState) {
    const empty = !s.albums[s.album]?.tracks.length;
    const choices = [{ title: 'Tanpa musik' }, ...s.albums];
    menu.replaceChildren(...choices.map((c, i) => {
      const on = i - 1 === s.album;
      const b = button(c.title, on ? 'chip album current' : 'chip album', () => { deps.onClick(); void murottal.selectAlbum(i - 1); }, { role: 'radio', 'aria-checked': String(on) });
      return b;
    }));
    status.textContent = s.message || ({ loading: 'Memuat daftar…', off: 'Musik mati', stopped: 'Berhenti', playing: 'Memutar', paused: 'Jeda', error: '' }[s.status]);
    playBtn.textContent = s.status === 'playing' ? 'Jeda' : 'Putar';
    for (const b of [playBtn, stopBtn, prevBtn, nextBtn]) (b as HTMLButtonElement).disabled = empty;
    muteBtn.textContent = s.muted ? 'Suara aktif' : 'Bisukan';
    loopBtn.textContent = LOOP[s.loop];
    volume.value = String(Math.round(s.volume * 100));
    list.replaceChildren(...(s.albums[s.album]?.tracks ?? []).map((t, i) => {
      const b = button(t.title, i === s.index ? 'track current' : 'track', () => { deps.onClick(); void murottal.select(i); });
      return el('li', {}, b);
    }));
  }
  const unsubscribe = murottal.subscribe(render);
  return { elements: [toggleBtn, panel], close: () => toggle(false), isOpen: () => !panel.hidden, dispose: unsubscribe };
}
