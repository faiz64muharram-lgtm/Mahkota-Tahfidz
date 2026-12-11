// Main sendiri: pilih juz, lalu 5 soal sambung ayat. Soal dan jawaban datang dari database
// (jawaban benar baru dibuka setelah satu soal dijawab). Tidak ada Hifzh Points di mode ini.
import type { SoloResult, SoloSession } from '../database/types.ts';
import { toUserMessage } from '../database/errors.ts';
import { button, el } from './dom.ts';

export const SOLO_JUZ = [30, 29, 28] as const;
export const SOLO_SECONDS = 40;

export interface SoloDeps {
  start(juz: number[]): Promise<SoloSession>;
  answer(session: string, n: number, choice: number): Promise<SoloResult>;
  onClose(): void;
}

export function showSolo(root: HTMLElement, deps: SoloDeps): { destroy(): void } {
  const screen = el('section', { class: 'solo-screen', 'aria-label': 'Main sendiri' });
  root.append(screen);
  let timer: ReturnType<typeof setInterval> | undefined;
  let gone = false;
  const stopTimer = () => { if (timer) clearInterval(timer); timer = undefined; };
  const show = (...nodes: Node[]) => screen.replaceChildren(el('div', { class: 'solo-card' }, ...nodes));

  function choose(note = '') {
    stopTimer();
    const boxes = SOLO_JUZ.map((j) => {
      const input = el('input', { type: 'checkbox', value: String(j), id: `solo-juz-${j}` });
      if (j === 30) (input as HTMLInputElement).checked = true;
      return { j, input: input as HTMLInputElement, label: el('label', { class: 'solo-juz', for: `solo-juz-${j}` }, input, el('span', {}, `Juz ${j}`)) };
    });
    const status = el('p', { class: 'form-status', role: 'status' }, note);
    const go = button('Mulai 5 soal', 'btn btn-gold', async () => {
      const juz = boxes.filter((b) => b.input.checked).map((b) => b.j);
      if (!juz.length) { status.textContent = 'Pilih minimal satu juz.'; return; }
      go.disabled = true; status.textContent = 'Menyiapkan soal…';
      try {
        const session = await deps.start(juz);
        if (!gone) play(session, juz, 0);
      } catch (error) {
        if (gone) return;
        go.disabled = false; status.textContent = toUserMessage(error);
      }
    });
    show(el('h2', {}, 'Main Sendiri'),
      el('p', { class: 'muted' }, 'Sambung ayat tanpa lawan: 5 soal dari juz yang kamu pilih. Mode ini tidak menambah Hifzh Points.'),
      el('div', { class: 'solo-juz-list', role: 'group', 'aria-label': 'Pilih juz' }, ...boxes.map((b) => b.label)),
      status, go, button('Kembali', 'btn btn-ghost', deps.onClose));
  }

  function play(session: SoloSession, juz: number[], index: number) {
    stopTimer();
    const q = session.questions[index]!;
    const LETTERS = ['A', 'B', 'C', 'D'];
    let locked = false;
    const feedback = el('p', { class: 'solo-feedback', role: 'status' });
    const clock = el('span', { class: 'solo-clock' });
    const optionButtons = q.options.map((text, i) => el('button', { type: 'button', class: 'arena-option', 'data-choice': String(i) },
      el('b', { 'aria-hidden': 'true' }, LETTERS[i]!), el('span', { class: 'arena-option-text', dir: 'rtl', lang: 'ar' }, text)));
    const next = button(index === 4 ? 'Lihat hasil' : 'Soal berikutnya', 'btn btn-gold', () => (index === 4 ? finish(session, juz, lastScore) : play(session, juz, index + 1)));
    next.hidden = true;
    let lastScore = 0;
    let left = SOLO_SECONDS;
    async function submit(choice: number) {
      if (locked) return;
      locked = true; stopTimer();
      optionButtons.forEach((b) => { (b as HTMLButtonElement).disabled = true; });
      try {
        const r = await deps.answer(session.id, index + 1, choice);
        if (gone) return;
        lastScore = r.score;
        optionButtons[r.correctIndex]?.classList.add('correct');
        if (!r.correct && choice >= 0) optionButtons[choice]?.classList.add('wrong');
        feedback.textContent = r.correct ? 'Benar, MasyaAllah!' : choice < 0 ? 'Waktu habis. Jawaban yang benar ditandai hijau.' : 'Belum tepat. Jawaban yang benar ditandai hijau.';
        next.hidden = false; next.focus();
      } catch (error) {
        if (gone) return;
        feedback.textContent = toUserMessage(error);
        next.textContent = 'Kembali'; next.hidden = false; next.onclick = () => choose(); // sesi rusak: mulai ulang
      }
    }
    optionButtons.forEach((b, i) => b.addEventListener('click', () => { void submit(i); }));
    const tick = () => { clock.textContent = `${left}s`; if (left <= 0) void submit(-1); left -= 1; };
    tick(); timer = setInterval(tick, 1000);
    show(el('p', { class: 'eyebrow' }, `Soal ${index + 1} dari 5 · Juz ${q.juz} · ${q.surahName} ayat ${q.ayah}`), clock,
      el('p', { class: 'arena-ayah', dir: 'rtl', lang: 'ar' }, q.prompt),
      el('div', { class: 'arena-options', role: 'group', 'aria-label': 'Pilihan lanjutan ayat' }, ...optionButtons),
      feedback, next);
  }

  function finish(_session: SoloSession, juz: number[], score: number) {
    stopTimer();
    show(el('h2', {}, 'Selesai'), el('p', { class: 'solo-score' }, `${score} / 5 benar`),
      el('p', { class: 'muted' }, score === 5 ? 'MasyaAllah, sempurna!' : score >= 3 ? 'Bagus, terus murajaah.' : 'Ayo ulangi, pelan-pelan dan teliti.'),
      button('Main lagi', 'btn btn-gold', async () => { try { const s = await deps.start(juz); if (!gone) play(s, juz, 0); } catch (e) { if (!gone) choose(toUserMessage(e)); } }),
      button('Pilih juz lain', 'btn btn-ghost', () => choose()),
      button('Kembali ke lobi', 'btn btn-ghost', deps.onClose));
  }

  choose();
  return { destroy() { gone = true; stopTimer(); screen.remove(); } };
}
