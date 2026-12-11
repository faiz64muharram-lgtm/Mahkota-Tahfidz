// HUD sosial: nama di atas kepala, chat, roda emote, dan daftar pemain (bisukan, blokir, laporkan).
import { EMOTES } from '../net/emotes.ts';
import { CHAT_MAX, REPORT_REASONS, type PublicPlayer, type ReportReason } from '../net/protocol.ts';
import type { ActionRequest } from '../world/actions.ts';
import { button, el } from './dom.ts';

const BUBBLE_MS = 5000;
const LOG_LIMIT = 60;
const LABEL_RANGE = 28;

export function createSocialHud(deps: {
  onAction(action: ActionRequest): void;
  onChat(text: string): boolean;
  onBlock(id: string, blocked: boolean): void;
  onReport(id: string, reason: ReportReason, details: string): void;
}) {
  const players = new Map<string, PublicPlayer>();
  const muted = new Set<string>();
  const labels = new Map<string, { box: HTMLElement; bubble: HTMLElement; until: number }>();
  let online = false;

  // ---- nama di atas kepala
  const labelLayer = el('div', { class: 'world-labels', 'aria-hidden': 'true' });
  function label(id: string) {
    let item = labels.get(id);
    if (!item) {
      const bubble = el('span', { class: 'bubble' });
      bubble.hidden = true;
      const box = el('div', { class: 'player-label', 'data-player': id }, bubble, el('b', {}, players.get(id)?.name ?? ''));
      labelLayer.append(box);
      labels.set(id, item = { box, bubble, until: 0 });
    }
    return item;
  }

  // ---- chat
  const log = el('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite' });
  const input = el('input', { type: 'text', class: 'chat-input', maxlength: String(CHAT_MAX), 'aria-label': 'Tulis pesan', autocomplete: 'off', enterkeyhint: 'send' });
  const form = el('form', { class: 'chat-form' }, input, el('button', { type: 'submit', class: 'chip' }, 'Kirim'));
  const chat = el('section', { class: 'chat', 'aria-label': 'Chat' }, log, form);
  function line(name: string, text: string, kind = '') {
    log.append(el('p', { class: kind }, ...(name ? [el('b', {}, `${name}: `)] : []), text));
    while (log.childElementCount > LOG_LIMIT) log.firstElementChild!.remove();
    log.scrollTop = log.scrollHeight;
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text && deps.onChat(text)) input.value = '';
    input.blur();
    chat.classList.remove('open');
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.blur(); chat.classList.remove('open'); } });
  function openChat() {
    if (input.disabled) return;
    closePanels();
    chat.classList.add('open');
    input.focus();
  }

  // ---- roda emote
  const choices: { label: string; action: ActionRequest }[] = [
    ...EMOTES.map((e) => ({ label: e.label, action: e.id as ActionRequest })),
    { label: 'Duduk', action: 'sit' }, { label: 'Berdiri', action: 'stand' },
  ];
  const wheel = el('div', { class: 'emote-wheel', role: 'dialog', 'aria-label': 'Roda emote' },
    el('div', { class: 'emote-ring' },
      ...choices.map((c, i) => {
        const angle = (i / choices.length) * Math.PI * 2;
        return button(c.label, 'emote', () => { deps.onAction(c.action); wheel.hidden = true; },
          { style: `--x:${Math.sin(angle).toFixed(3)};--y:${(-Math.cos(angle)).toFixed(3)}`, 'data-emote': c.action });
      }),
      button('Tutup', 'emote emote-close', () => { wheel.hidden = true; })));
  wheel.hidden = true;
  wheel.addEventListener('click', (e) => { if (e.target === wheel) wheel.hidden = true; });

  // ---- daftar pemain dan moderasi
  const list = el('div', { class: 'player-list' });
  const panel = el('div', { class: 'players-panel', role: 'dialog', 'aria-label': 'Pemain online' },
    el('div', { class: 'players-head' }, el('h2', {}, 'Pemain lain'), button('Tutup', 'chip', () => { panel.hidden = true; })), list);
  panel.hidden = true;
  let reporting: string | null = null;
  function renderList() {
    if (!players.size) return list.replaceChildren(el('p', { class: 'muted small' }, 'Belum ada pemain lain.'));
    list.replaceChildren(...[...players.values()].map((p) => {
      const row = el('div', { class: 'player-row', 'data-player': p.id }, el('b', {}, p.name),
        button(muted.has(p.id) ? 'Bunyikan' : 'Bisukan', 'chip', () => {
          if (muted.has(p.id)) muted.delete(p.id); else muted.add(p.id);
          renderList();
        }),
        button(p.blocked ? 'Buka blokir' : 'Blokir', 'chip', () => deps.onBlock(p.id, !p.blocked)),
        button('Laporkan', 'chip', () => { reporting = reporting === p.id ? null : p.id; renderList(); }));
      if (reporting !== p.id) return row;
      const reason = el('select', { 'aria-label': 'Alasan' }, ...REPORT_REASONS.map(([value, text]) => el('option', { value }, text)));
      const details = el('input', { type: 'text', maxlength: '500', placeholder: 'Keterangan (opsional)', 'aria-label': 'Keterangan' });
      row.append(el('div', { class: 'report-form' }, reason, details,
        button('Kirim laporan', 'chip', () => { deps.onReport(p.id, reason.value as ReportReason, details.value); reporting = null; renderList(); })));
      return row;
    }));
  }

  const closePanels = () => { wheel.hidden = true; panel.hidden = true; };
  const emoteButton = button('Emote', 'chip', () => { panel.hidden = true; wheel.hidden = !wheel.hidden; });
  const chatButton = button('Chat', 'chip chat-toggle', () => { if (chat.classList.contains('open')) chat.classList.remove('open'); else openChat(); });
  const playersButton = button('Pemain (0)', 'chip', () => { wheel.hidden = true; panel.hidden = !panel.hidden; if (!panel.hidden) renderList(); });
  const bar = el('div', { class: 'social-bar' }, emoteButton, chatButton, playersButton);

  function refreshCount() { playersButton.textContent = `Pemain (${players.size})`; }
  function removePlayer(id: string) {
    players.delete(id); muted.delete(id);
    labels.get(id)?.box.remove(); labels.delete(id);
    if (reporting === id) reporting = null;
  }

  return {
    elements: [labelLayer, chat, bar, wheel, panel],
    openChat,
    toggleWheel: () => emoteButton.click(),
    closePanels,
    wheelOpen: () => !wheel.hidden,
    setOnline(value: boolean, hint: string) {
      online = value;
      input.disabled = !value;
      input.placeholder = value ? 'Tulis pesan…' : hint;
      playersButton.disabled = chatButton.disabled = !value;
      if (!value) { for (const id of [...players.keys()]) removePlayer(id); refreshCount(); panel.hidden = true; chat.classList.remove('open'); input.blur(); }
    },
    isOnline: () => online,
    setPlayers(all: PublicPlayer[]) {
      for (const id of [...players.keys()]) removePlayer(id);
      all.forEach((p) => players.set(p.id, p));
      refreshCount(); if (!panel.hidden) renderList();
    },
    join(player: PublicPlayer) { players.set(player.id, player); line('', `${player.name} bergabung.`, 'system'); refreshCount(); if (!panel.hidden) renderList(); },
    leave(id: string) {
      const name = players.get(id)?.name;
      removePlayer(id); refreshCount();
      if (name) line('', `${name} keluar.`, 'system');
      if (!panel.hidden) renderList();
    },
    setBlocked(id: string, blocked: boolean) {
      const p = players.get(id);
      if (p) players.set(id, { ...p, blocked });
      if (blocked) { const item = labels.get(id); if (item) item.bubble.hidden = true; }
      if (!panel.hidden) renderList();
    },
    player: (id: string) => players.get(id),
    list: () => [...players.values()].map((p) => ({ id: p.id, name: p.name })),
    receiveChat(from: string, name: string, text: string, mine: boolean) {
      if (muted.has(from) || players.get(from)?.blocked) return;
      line(name, text, mine ? 'mine' : '');
      if (mine) return;
      const item = label(from);
      item.bubble.textContent = text.length > 80 ? `${text.slice(0, 80)}…` : text;
      item.bubble.hidden = false;
      item.until = performance.now() + BUBBLE_MS;
    },
    system: (text: string) => line('', text, 'system'),
    /** Menempatkan label di atas kepala. `heads` hanya berisi pemain yang digambar. */
    placeLabels(heads: { id: string; screen: { x: number; y: number } | null; distance: number }[]) {
      const shown = new Set<string>();
      const t = performance.now();
      for (const head of heads) {
        if (!head.screen || head.distance > LABEL_RANGE || !players.has(head.id)) continue;
        const item = label(head.id);
        shown.add(head.id);
        item.box.hidden = false;
        item.box.style.transform = `translate(${Math.round(head.screen.x)}px, ${Math.round(head.screen.y)}px) translate(-50%, -100%)`;
        if (item.until < t) item.bubble.hidden = true;
      }
      for (const [id, item] of labels) if (!shown.has(id)) item.box.hidden = true;
    },
  };
}
