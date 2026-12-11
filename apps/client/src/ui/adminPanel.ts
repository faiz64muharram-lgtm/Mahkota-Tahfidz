// Panel admin (cheat): lari cepat, terbang, tembus dinding, spectator, teleport, ikuti, kick, pengumuman.
// Hanya muncul bila SERVER mengonfirmasi akun ini admin dari database. Semua perintah dicek ulang di server.
import type { AdminAction } from '../net/protocol.ts';
import { isCheating, NO_ADMIN, SPEEDS, TELEPORT_PLACES, type AdminMode } from '../world/adminMode.ts';
import { button, el } from './dom.ts';

export interface AdminDeps {
  send(action: AdminAction): void;
  players(): { id: string; name: string }[];
  /** Ikuti kamera ke pemain (null = berhenti). */
  follow(id: string | null): void;
  unlockAll(): Promise<string>;
  /** Tombol layar sentuh untuk naik (+1) / turun (-1) saat terbang; 0 = lepas. */
  flyHold(axis: number): void;
}

export function createAdminPanel(deps: AdminDeps) {
  let mode: AdminMode = NO_ADMIN;
  let followId: string | null = null;
  const status = el('p', { class: 'admin-status', role: 'status' });
  const panel = el('section', { class: 'admin-panel', 'aria-label': 'Panel admin', hidden: '' });
  const toggle = button('Admin', 'chip admin-toggle', () => { panel.hidden = !panel.hidden; refresh(); });
  toggle.hidden = true;

  const push = (patch: Partial<AdminMode>) => { mode = { ...mode, ...patch }; deps.send({ kind: 'mode', mode }); refresh(); };
  const speedButtons = SPEEDS.map((v) => button(`×${v}`, 'chip admin-speed', () => push({ speed: v })));
  const check = (label: string, key: 'fly' | 'noclip' | 'hidden') => {
    const input = el('input', { type: 'checkbox', 'data-mode': key });
    input.addEventListener('change', () => push({ [key]: (input as HTMLInputElement).checked }));
    return { input: input as HTMLInputElement, row: el('label', { class: 'admin-check' }, input, el('span', {}, label)) };
  };
  const fly = check('Terbang (Spasi naik, C turun)', 'fly'), noclip = check('Tembus dinding', 'noclip'), hidden = check('Tak terlihat pemain lain', 'hidden');
  const hold = (label: string, axis: number) => {
    const b = button(label, 'chip admin-hold', () => {});
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); deps.flyHold(axis); });
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => deps.flyHold(0));
    return b;
  };
  const holds = el('div', { class: 'admin-row' }, hold('▲ Naik', 1), hold('▼ Turun', -1));

  const placeSelect = el('select', { 'aria-label': 'Tempat teleport' }, ...TELEPORT_PLACES.map((p, i) => el('option', { value: String(i) }, p.name))) as HTMLSelectElement;
  const playerSelect = el('select', { 'aria-label': 'Pilih pemain' }) as HTMLSelectElement;
  const announce = el('input', { type: 'text', maxlength: '300', placeholder: 'Isi pengumuman untuk semua pemain', 'aria-label': 'Pengumuman' }) as HTMLInputElement;
  const selected = () => playerSelect.value || null;
  const need = (fn: (id: string) => void) => () => { const id = selected(); if (id) fn(id); else status.textContent = 'Belum ada pemain lain.'; };
  const followBtn = button('Ikuti (spectate)', 'chip', need((id) => { followId = id; deps.follow(id); refresh(); }));
  const stopBtn = button('Berhenti ikuti', 'chip', () => { followId = null; deps.follow(null); refresh(); });

  const form = el('form', { class: 'admin-row' }, announce, el('button', { type: 'submit', class: 'chip' }, 'Umumkan'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = announce.value.trim();
    if (t) { deps.send({ kind: 'announce', text: t }); announce.value = ''; }
  });

  panel.append(
    el('h3', {}, 'Panel Admin'),
    el('p', { class: 'muted' }, 'Mode ini tidak mengubah Hifzh Points, hasil pertandingan, atau jawaban. Saat aktif: tidak bisa masuk arena dan parkour tidak dicatat.'),
    el('div', { class: 'admin-row', role: 'group', 'aria-label': 'Kecepatan lari' }, el('b', {}, 'Lari:'), ...speedButtons),
    fly.row, noclip.row, hidden.row, holds,
    el('div', { class: 'admin-row' },
      button('Mode Spectator', 'chip', () => push({ speed: 3, fly: true, noclip: true, hidden: true })),
      button('Matikan semua', 'chip', () => { followId = null; deps.follow(null); push({ ...NO_ADMIN }); })),
    el('div', { class: 'admin-row' }, placeSelect, button('Teleport', 'chip', () => {
      const p = TELEPORT_PLACES[Number(placeSelect.value)];
      if (p) deps.send({ kind: 'teleport', x: p.x, z: p.z, y: p.y });
    })),
    el('div', { class: 'admin-row' }, playerSelect,
      button('Teleport ke dia', 'chip', need((id) => deps.send({ kind: 'teleportTo', id }))), followBtn, stopBtn,
      button('Keluarkan', 'chip chip-danger', need((id) => { if (confirm('Keluarkan pemain ini dari server?')) deps.send({ kind: 'kick', id }); }))),
    form,
    el('div', { class: 'admin-row' }, button('Buka semua outfit & pet', 'chip', async () => {
      status.textContent = 'Membuka…';
      try { status.textContent = await deps.unlockAll(); } catch { status.textContent = 'Gagal membuka item. Pastikan migration 010 sudah dijalankan.'; }
    })),
    status,
  );

  function refresh() {
    speedButtons.forEach((b, i) => b.classList.toggle('active', SPEEDS[i] === mode.speed));
    fly.input.checked = mode.fly; noclip.input.checked = mode.noclip; hidden.input.checked = mode.hidden;
    holds.hidden = !mode.fly;
    toggle.classList.toggle('active', isCheating(mode));
    const current = playerSelect.value;
    playerSelect.replaceChildren(...deps.players().map((p) => el('option', { value: p.id }, p.name)));
    if (current) playerSelect.value = current;
    stopBtn.hidden = !followId;
    status.textContent = followId ? 'Kamera mengikuti pemain.' : isCheating(mode) ? `Mode admin aktif${mode.hidden ? ' (tak terlihat)' : ''}.` : status.textContent;
  }

  return {
    elements: [toggle, panel],
    /** Dipanggil saat server mengonfirmasi (welcome.admin). */
    setAdmin(admin: boolean) { toggle.hidden = !admin; if (!admin) panel.hidden = true; },
    setMode(next: AdminMode) { mode = next; refresh(); },
    stopFollowing() { followId = null; refresh(); },
    refresh,
  };
}
