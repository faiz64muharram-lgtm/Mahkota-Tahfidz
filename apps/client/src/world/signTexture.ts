// Menggambar isi papan ke canvas: mading (foto ditempel di papan gabus) dan papan juara (nama + poin).
// Data foto dari berkas di public/assets/mading; data juara dari database. Tidak ada gambar dari internet.
import type { LeaderboardRow } from '../database/types.ts';
import { BOARD_ROWS } from './board.ts';
import { EMPTY_TEXT, MADING_SLOTS, photoUrl, type MadingSlot } from './mading.ts';

export type MadingTexState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; slots: MadingSlot[] };
export type BoardTexState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; rows: LeaderboardRow[] };

const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'system-ui, "Segoe UI", sans-serif';
const rand = (seed: number) => { const x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); };

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const lines: string[] = []; let line = '';
  for (const w of text.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > max && line) { lines.push(line); line = w; } else line = next;
  }
  lines.push(line);
  lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, x, y + i * lh));
}

export function drawMading(canvas: HTMLCanvasElement, state: MadingTexState, images: Map<string, HTMLImageElement | 'missing'>) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width, H = canvas.height;
  // papan gabus
  ctx.fillStyle = '#b98a55'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rand(i) > 0.5 ? 'rgba(90,58,28,.18)' : 'rgba(235,200,150,.2)';
    ctx.fillRect(rand(i + 9) * W, rand(i + 31) * H, 3 + rand(i + 5) * 6, 3 + rand(i + 17) * 5);
  }
  // judul
  ctx.fillStyle = '#efe3c8'; ctx.fillRect(W * 0.3, 26, W * 0.4, 138);
  ctx.strokeStyle = '#7a4f30'; ctx.lineWidth = 8; ctx.strokeRect(W * 0.3, 26, W * 0.4, 138);
  ctx.textAlign = 'center'; ctx.fillStyle = '#1f5c4a'; ctx.font = `700 34px ${SANS}`; ctx.fillText('MAHKOTA TAHFIDZ', W / 2, 74);
  ctx.fillStyle = '#3a2a1a'; ctx.font = `700 76px ${SERIF}`; ctx.fillText('MADING', W / 2, 146);

  const slots = state.kind === 'ready' ? state.slots : Array.from({ length: MADING_SLOTS }, () => ({ file: null, title: '', caption: '', link: null }) as MadingSlot);
  const cols = 5, cw = W / cols, top = 210, rowH = (H - top - 20) / 2;
  slots.forEach((slot, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = cw * (col + 0.5), cy = top + rowH * (row + 0.5);
    const fw = cw - 60, fh = Math.min(rowH - 30, fw * 1.28);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate((rand(i + 3) - 0.5) * 0.09);
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#fbf7ea'; ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
    ctx.shadowColor = 'transparent';
    const px = -fw / 2 + 18, py = -fh / 2 + 18, pw = fw - 36, ph = fh - 18 - 74;
    const img = slot.file ? images.get(slot.file) : undefined;
    if (img && img !== 'missing') {
      const r = Math.max(pw / img.naturalWidth, ph / img.naturalHeight);
      ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
      ctx.drawImage(img, px + (pw - img.naturalWidth * r) / 2, py + (ph - img.naturalHeight * r) / 2, img.naturalWidth * r, img.naturalHeight * r);
      ctx.restore();
    } else {
      ctx.fillStyle = '#e9ddc0'; ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = '#6b573d'; ctx.font = `600 30px ${SANS}`; ctx.textAlign = 'center';
      wrap(ctx, slot.file && img === 'missing' ? 'Berkas foto tidak ditemukan' : state.kind === 'loading' ? 'Memuat…' : EMPTY_TEXT, 0, py + ph / 2 - 6, pw - 20, 38);
    }
    ctx.fillStyle = '#3a2a1a'; ctx.textAlign = 'center'; ctx.font = `600 30px ${SANS}`;
    ctx.fillText(fit(ctx, slot.title || `Foto ${i + 1}`, pw), 0, fh / 2 - 30);
    // paku
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, -fh / 2 + 6, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(-5, -fh / 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
  if (state.kind === 'error') {
    ctx.fillStyle = 'rgba(40,20,8,.85)'; ctx.fillRect(W * 0.2, H * 0.46, W * 0.6, 110);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `600 36px ${SANS}`; ctx.fillText('Daftar foto mading tidak bisa dimuat (mading.json).', W / 2, H * 0.46 + 66);
  }
}

export function drawBoard(canvas: HTMLCanvasElement, state: BoardTexState) {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width, H = canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#10392d'); g.addColorStop(1, '#0a2119');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d2ac5a'; ctx.lineWidth = 10; ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = 'rgba(210,172,90,.45)'; ctx.lineWidth = 3; ctx.strokeRect(44, 44, W - 88, H - 88);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d2ac5a'; ctx.font = `600 36px ${SANS}`; ctx.fillText('M A H K O T A   T A H F I D Z', W / 2, 112);
  ctx.fillStyle = '#f7f2e6'; ctx.font = `700 96px ${SERIF}`; ctx.fillText('PAPAN JUARA', W / 2, 205);
  ctx.fillStyle = '#9fb8ad'; ctx.font = `500 34px ${SANS}`; ctx.fillText('10 besar Hifzh Points', W / 2, 256);

  const rows = state.kind === 'ready' ? state.rows.slice(0, BOARD_ROWS) : [];
  if (!rows.length) {
    ctx.fillStyle = '#f7f2e6'; ctx.font = `600 44px ${SANS}`;
    const msg = state.kind === 'loading' ? 'Memuat juara…'
      : state.kind === 'error' ? 'Papan belum bisa dimuat. Pastikan migration 005 sudah dijalankan.' : 'Belum ada juara. Menangkan pertandingan di arena!';
    wrap(ctx, msg, W / 2, H / 2, W - 300, 60);
    return;
  }
  const x0 = 130, x1 = W - 130, top = 300, rh = (H - top - 90) / BOARD_ROWS;
  rows.forEach((r, i) => {
    const y = top + i * rh;
    ctx.fillStyle = r.rank <= 3 ? 'rgba(210,172,90,.20)' : i % 2 ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.08)';
    ctx.fillRect(x0, y + 4, x1 - x0, rh - 8);
    const mid = y + rh / 2 + 17;
    ctx.textAlign = 'center'; ctx.fillStyle = r.rank <= 3 ? '#ffd86b' : '#d2ac5a'; ctx.font = `700 54px ${SERIF}`; ctx.fillText(String(r.rank), x0 + 60, mid + 4);
    ctx.textAlign = 'left'; ctx.fillStyle = '#f7f2e6'; ctx.font = `600 50px ${SANS}`; ctx.fillText(fit(ctx, r.username, x1 - x0 - 420), x0 + 140, mid);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd86b'; ctx.font = `700 52px ${SANS}`; ctx.fillText(`${r.totalPoints}`, x1 - 30, mid);
  });
}

/** Memuat foto mading (hanya berkas lokal) dan memanggil `redraw` tiap ada yang selesai. */
export function loadMadingImages(slots: MadingSlot[], images: Map<string, HTMLImageElement | 'missing'>, redraw: () => void): void {
  for (const s of slots) {
    if (!s.file || images.has(s.file)) continue;
    const file = s.file;
    const img = new Image();
    img.onload = () => { images.set(file, img); redraw(); };
    img.onerror = () => { images.set(file, 'missing'); redraw(); };
    img.src = photoUrl(file);
  }
}