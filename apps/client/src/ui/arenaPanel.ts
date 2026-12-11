// Layar pertandingan tahfidz. Hanya menampilkan keadaan dari server dan mengirim teks jawaban;
// benar/salah, waktu, pemenang, dan poin seluruhnya ditentukan server.
import { CHOICES, ROUNDS, type MatchView } from '../arena/types.ts';
import { arenaTitle } from '../arena/layout.ts';
import { button, el } from './dom.ts';

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} dtk`;
const TITLE = { win: 'Kamu menang', loss: 'Kamu kalah', draw: 'Seri', cancelled: 'Pertandingan dibatalkan' } as const;

export function createArenaPanel(deps: {
  /** false = pesan tidak terkirim (misalnya koneksi putus). */
  onAnswer(matchId: string, round: number, choice: number): boolean;
  onLeave(): void;
  touch?: boolean;
}) {
  let view: MatchView | null = null;
  let endsAt: number | null = null;
  let roundKey = '', sentKey = '';
  let confirmTimer: ReturnType<typeof setTimeout> | undefined;

  const title = el('h2', {});
  const timer = el('b', { class: 'arena-timer', role: 'timer' });
  const leave = button('Keluar', 'chip arena-leave', () => {
    const risky = view && ['countdown', 'question', 'reveal'].includes(view.phase);
    if (risky && leave.dataset.confirm !== 'yes') {
      // Dua kali tekan supaya tidak menyerah tanpa sengaja.
      leave.dataset.confirm = 'yes';
      leave.textContent = 'Yakin menyerah?';
      confirmTimer = setTimeout(resetLeave, 4000);
      return;
    }
    resetLeave();
    deps.onLeave();
  });
  function resetLeave() { clearTimeout(confirmTimer); leave.dataset.confirm = ''; leave.textContent = 'Keluar'; }

  const players = el('div', { class: 'arena-players' });
  const message = el('p', { class: 'arena-message', role: 'status' });
  const meta = el('p', { class: 'arena-meta' });
  const prompt = el('p', { class: 'arena-ayah', dir: 'rtl', lang: 'ar' });
  const LETTERS = ['A', 'B', 'C', 'D'];
  let chosen = -1;
  const optionButtons = Array.from({ length: CHOICES }, (_, i) => {
    const text = el('span', { class: 'arena-option-text', dir: 'rtl', lang: 'ar' });
    const b = el('button', { type: 'button', class: 'arena-option', 'aria-pressed': 'false' }, el('b', { 'aria-hidden': 'true' }, LETTERS[i]!), text);
    b.addEventListener('click', () => { if (!b.disabled) { chosen = i; render(); } });
    return { b, text };
  });
  const send = el('button', { type: 'submit', class: 'btn btn-gold' }, 'Kirim jawaban');
  const form = el('form', { class: 'arena-form' }, el('div', { class: 'arena-options', role: 'group', 'aria-label': 'Pilihan lanjutan ayat' }, ...optionButtons.map((o) => o.b)), send);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!view || chosen < 0 || sentKey === roundKey) return;
    if (!deps.onAnswer(view.matchId, view.round, chosen)) { message.textContent = 'Jawaban belum terkirim. Periksa koneksi.'; return; }
    sentKey = roundKey;
    render();
  });

  const detail = el('div', { class: 'arena-detail' });
  const source = el('p', { class: 'arena-source' }, 'Teks Al-Qur’an: Tanzil Project — ',
    el('a', { href: 'https://tanzil.net', target: '_blank', rel: 'noreferrer' }, 'tanzil.net'));
  // Pertandingan hanya nyaman dimainkan mendatar di HP. Saat tegak, layar ini menutup panel dan meminta HP dimiringkan.
  const rotate = el('div', { class: 'arena-rotate', role: 'alert' },
    el('span', { class: 'arena-rotate-icon', 'aria-hidden': 'true' }, '⟳'),
    el('b', {}, 'Miringkan HP kamu'),
    el('p', {}, 'Arena tahfidz hanya bisa dimainkan dengan layar landscape (mendatar). Putar HP, pertandingan lanjut di sini. Waktu soal tetap berjalan.'),
    button('Keluar dari arena', 'chip', () => leave.click()));
  const element = el('section', { class: 'arena-panel', 'aria-label': 'Pertandingan tahfidz' }, rotate,
    el('header', {}, title, timer, leave),
    el('div', { class: 'arena-body' }, players, meta, message, prompt, form, detail, source));
  element.hidden = true;

  function playerCard(index: number) {
    const p = view!.players[index];
    const mine = index === view!.you;
    const asking = view!.phase === 'question';
    const status = !p ? 'Menunggu lawan…' : !p.connected ? 'Terputus, ditunggu…' : asking ? (p.answered ? 'Sudah menjawab' : 'Sedang menjawab…') : mine ? 'Kamu' : 'Lawan';
    // Lencana hanya huruf awal nama: tanpa gambar wajah.
    return el('div', { class: `arena-player${mine ? ' mine' : ''}` },
      el('span', { class: 'arena-badge', 'aria-hidden': 'true' }, p ? (p.name.trim()[0] ?? 'S').toUpperCase() : '…'),
      el('div', {}, el('b', {}, p?.name ?? '—'), el('small', {}, status)),
      el('strong', { title: 'Jawaban benar' }, p ? String(p.correct) : '0'));
  }

  function render() {
    const v = view!;
    title.textContent = arenaTitle(v.arena);
    players.replaceChildren(playerCard(0), playerCard(1));
    const q = v.question;
    meta.textContent = q ? `Ronde ${v.round}/${ROUNDS} · Juz ${q.juz} · Surah ${q.surahName}` : '';
    prompt.textContent = q?.prompt ?? '';
    prompt.hidden = !q;
    const answered = !!v.players[v.you]?.answered || sentKey === roundKey;
    form.hidden = v.phase !== 'question' && v.phase !== 'reveal';
    send.hidden = v.phase !== 'question';
    send.disabled = answered || chosen < 0;
    optionButtons.forEach((o, i) => {
      o.text.textContent = q?.options[i] ?? '';
      o.b.disabled = answered;
      o.b.classList.toggle('chosen', chosen === i);
      o.b.setAttribute('aria-pressed', String(chosen === i));
      // Saat ronde dibuka: tandai pilihan yang benar (teksnya sama dengan jawaban).
      o.b.classList.toggle('correct', !!v.reveal && q?.options[i] === v.reveal.answer);
    });

    message.textContent = v.phase === 'waiting' ? 'Kamu sudah duduk. Menunggu santri lain masuk ke arena ini.'
      : v.phase === 'preparing' ? 'Menyiapkan soal…'
      : v.phase === 'countdown' ? 'Bersiap. 5 soal sambung ayat dari Juz 28, 29, dan 30.'
      : v.phase === 'saving' ? 'Menyimpan hasil…'
      : v.phase === 'question' ? (answered ? 'Jawaban terkirim. Menunggu ronde ditutup.' : 'Pilih lanjutan yang benar (A–D), lalu kirim. Hanya satu kali kirim.') : '';
    message.hidden = !message.textContent;

    const rows: Node[] = [];
    if (v.reveal) {
      rows.push(el('p', { class: 'arena-meta' }, `Lanjutannya · QS. ${v.reveal.surahName}: ${v.reveal.ayah}`),
        el('p', { class: 'arena-ayah arena-answer', dir: 'rtl', lang: 'ar' }, v.reveal.answer),
        el('ul', {}, ...v.reveal.results.map((r, i) => el('li', { class: r.correct ? 'right' : 'wrong' },
          `${v.players[i]?.name ?? 'Lawan'}: ${!r.answered ? 'tidak menjawab' : `${r.correct ? 'benar' : 'belum tepat'} (${seconds(r.timeMs)})`}`))));
    }
    if (v.outcome) {
      rows.push(el('h3', { class: `arena-result ${v.outcome.kind}` }, TITLE[v.outcome.kind]),
        ...(v.outcome.points > 0 && v.outcome.saved ? [el('p', { class: 'arena-points' }, `+${v.outcome.points} Hifzh Points`)] : []),
        ...(v.outcome.reason ? [el('p', {}, v.outcome.reason)] : []),
        el('ul', {}, ...v.outcome.scores.map((s, i) => el('li', {},
          `${v.players[i]?.name ?? (i === v.you ? 'Kamu' : 'Lawan')}: ${s.correct} benar · total ${seconds(s.timeMs)}`))));
    }
    detail.replaceChildren(...rows);
    detail.hidden = !rows.length;
    // Hanya tampil bila ada teks ayat di layar.
    source.hidden = !q && !v.reveal;
    tick();
  }

  function tick() {
    if (!view || endsAt === null) { timer.textContent = ''; return; }
    const left = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000));
    const text = view.phase === 'countdown' ? `Mulai ${left}` : view.phase === 'question' ? `${left} dtk` : '';
    if (timer.textContent !== text) timer.textContent = text;
    timer.classList.toggle('urgent', view.phase === 'question' && left <= 10);
  }

  return {
    element,
    update(next: MatchView | null) {
      if (!next) {
        view = null; endsAt = null; roundKey = sentKey = ''; chosen = -1; element.hidden = true; resetLeave();
        return;
      }
      if (!view || view.phase !== next.phase) resetLeave();
      const nextKey = `${next.matchId}:${next.round}`;
      const newQuestion = next.phase === 'question' && nextKey !== roundKey;
      if (newQuestion) { roundKey = nextKey; chosen = -1; }
      view = next;
      endsAt = next.endsInMs === null ? null : performance.now() + next.endsInMs;
      element.hidden = false;
      element.dataset.phase = next.phase;
      element.dataset.round = String(next.round);
      render();
    },
    tick,
    isOpen: () => !element.hidden,
    dispose() { clearTimeout(confirmTimer); },
  };
}
