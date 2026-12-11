import { el, button } from './dom.ts';
import { CHECKPOINTS, courseById, formatTime, type Run } from '../world/parkour.ts';

export const NPC_NAME = 'ADMIN — FAIZ MUHARRAM';
/** Sapaan dari spesifikasi. NPC ini hanya karakter di dunia: tidak punya hak admin apa pun. */
export const NPC_GREETING = 'MasyaAllah, akhirnya sampai juga! Selamat datang di puncak MAHKOTA TAHFIDZ.';

export interface RunResult { best: number | null; record: boolean; saved: boolean; }

export function createParkourHud(deps: { onCheckpoint(): void; onSound(name: 'checkpoint' | 'finish'): void }) {
  const clock = el('p', { class: 'parkour-clock', 'aria-live': 'off' });
  const detail = el('p', { class: 'parkour-detail', role: 'status' });
  const back = button('Ke checkpoint', 'chip', () => deps.onCheckpoint());
  const title = el('small', {}, 'PARKOUR UTAMA');
  const panel = el('section', { class: 'parkour-hud', 'aria-label': 'Parkour' }, title, clock, detail, back);
  panel.hidden = true;

  const label = el('div', { class: 'npc-label', 'aria-hidden': 'true' }, NPC_NAME);
  label.hidden = true;
  const dialog = el('section', { class: 'npc-dialog', role: 'dialog', 'aria-label': NPC_NAME },
    el('h2', {}, NPC_NAME), el('p', {}, NPC_GREETING), button('Tutup', 'chip', () => closeDialog()));
  dialog.hidden = true;
  const closeDialog = () => { dialog.hidden = true; };

  let shown = '', lastCp = 0, lastStatus = '';
  let result: RunResult | null = null;
  return {
    elements: [panel, label, dialog],
    openDialog: () => { dialog.hidden = false; },
    closeDialog,
    isDialogOpen: () => !dialog.hidden,
    setResult(r: RunResult | null) { result = r; },
    /** Dipanggil tiap frame. `localRun` untuk tampilan cepat; server yang resmi. */
    update(run: Run) {
      if (run.cp > lastCp && run.status === 'running') deps.onSound('checkpoint');
      if (run.status === 'finished' && lastStatus !== 'finished') deps.onSound('finish');
      lastCp = run.cp; lastStatus = run.status;
      if (run.status === 'idle') result = null;
      panel.hidden = run.status === 'idle';
      if (panel.hidden) return;
      const text = formatTime(run.seconds);
      const detailText = run.status === 'finished'
        ? (result === null ? 'Selesai! Menunggu server…'
          : result.saved ? `Selesai! ${result.record ? 'Rekor pribadi baru. ' : ''}Terbaik: ${formatTime(result.best ?? run.seconds)}`
          : 'Selesai! Waktu ini tidak tersimpan (server belum mencatat rekor).')
        : `Checkpoint ${run.cp}/${CHECKPOINTS}`;
      title.textContent = `PARKOUR · ${(courseById(run.course)?.name ?? 'Utama').toUpperCase()}`;
      const key = `${text}|${detailText}|${run.status}`;
      if (key === shown) return;
      shown = key;
      clock.textContent = text; detail.textContent = detailText;
      back.hidden = run.status !== 'running';
    },
    placeLabel(screen: { x: number; y: number } | null, scale: number) {
      label.hidden = !screen;
      if (screen) label.style.transform = `translate(${Math.round(screen.x)}px, ${Math.round(screen.y)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
    },
  };
}
