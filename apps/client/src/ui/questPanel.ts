import { button, el } from './dom.ts';
import type { QuestRow } from '../database/types.ts';

/** Tanggal hari ini di WIB (UTC+7), dipakai untuk mendeteksi pergantian hari saat panel terbuka. */
export const wibDay = (now = Date.now()): string => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);

/** Quest harian dari database. Kemajuan dan XP hanya ditulis server; panel ini hanya membaca. */
export function createQuestPanel(deps: { load(): Promise<QuestRow[]> }) {
  const list = el('ul', { class: 'quest-list' });
  const note = el('p', { class: 'quest-note', role: 'status' });
  const panel = el('section', { class: 'quest-panel', role: 'dialog', 'aria-label': 'Quest harian' },
    el('h2', {}, 'Quest Harian'), note, list,
    el('p', { class: 'quest-foot' }, 'XP tidak sama dengan Hifzh Points. Reset tiap hari pukul 00.00 WIB. Dua misi bonus berganti tiap hari.'),
    button('Tutup', 'chip', () => toggle(false)));
  panel.hidden = true;
  const toggleButton = button('Quest', 'chip', () => toggle(Boolean(panel.hidden)), { 'aria-expanded': 'false' });
  let seq = 0, day = wibDay(), watch: ReturnType<typeof setInterval> | undefined;
  function toggle(open: boolean) {
    panel.hidden = !open; toggleButton.setAttribute('aria-expanded', String(open));
    if (watch) { clearInterval(watch); watch = undefined; }
    if (open) {
      day = wibDay(); void refresh();
      // Bila panel dibiarkan terbuka melewati 00.00 WIB, muat ulang otomatis supaya tidak menampilkan quest kemarin.
      watch = setInterval(() => { if (wibDay() !== day) { day = wibDay(); void refresh(); } }, 20_000);
    }
  }
  async function refresh() {
    const mine = ++seq;
    note.textContent = list.childElementCount ? '' : 'Memuat…';
    try {
      const rows = await deps.load();
      if (mine !== seq) return;
      note.textContent = rows.length ? '' : 'Belum ada quest. Jalankan migration 007 di Supabase (lihat docs/PHASE7.md).';
      list.replaceChildren(...rows.map((q) => el('li', { class: q.completed ? 'done' : '' },
        el('strong', {}, q.title), el('span', {}, ` +${q.xp} XP`),
        el('small', {}, q.description),
        el('progress', { max: String(q.target), value: String(Math.min(q.progress, q.target)) }),
        el('small', {}, q.completed ? 'Selesai' : `${Math.min(q.progress, q.target)}/${q.target}`))));
    } catch {
      if (mine === seq) note.textContent = 'Quest gagal dimuat. Pastikan migration 007 sudah dijalankan.';
    }
  }
  return { toggleButton, panel, refresh: () => { if (!panel.hidden) void refresh(); }, close: () => toggle(false), isOpen: () => !panel.hidden };
}
