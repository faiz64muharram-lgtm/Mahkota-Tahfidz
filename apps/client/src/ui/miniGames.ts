import { button, el } from './dom.ts';
import { flip, memoryDone, newMemory, newOrder, newQuiz, orderNext, settle, type Memory, type Order, type Question } from '../minigames/logic.ts';

const BEST = 'mt-minigame-best';
const loadBest = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(BEST) ?? '{}') as Record<string, number>; } catch { return {}; } };
function saveBest(key: string, value: number, lowerIsBetter: boolean): boolean {
  const all = loadBest(), old = all[key];
  if (old !== undefined && (lowerIsBetter ? value >= old : value <= old)) return false;
  all[key] = value;
  try { localStorage.setItem(BEST, JSON.stringify(all)); } catch { /* penyimpanan dimatikan: rekor hanya untuk sesi ini */ }
  return true;
}

/** Mini game latihan. Tidak memberi poin/XP dan tidak berhubungan dengan server. */
export function createMiniGames() {
  const stage = el('div', { class: 'mini-stage' });
  const panel = el('section', { class: 'quest-panel mini-panel', role: 'dialog', 'aria-label': 'Mini game' },
    el('h2', {}, 'Mini Game'), stage,
    el('p', { class: 'quest-foot' }, 'Hanya latihan santai: tidak menambah XP atau Hifzh Points.'),
    button('Tutup', 'chip', () => toggle(false)));
  panel.hidden = true;
  const toggleButton = button('Mini Game', 'chip', () => toggle(Boolean(panel.hidden)), { 'aria-expanded': 'false' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  function toggle(open: boolean) { panel.hidden = !open; toggleButton.setAttribute('aria-expanded', String(open)); if (timer) clearTimeout(timer); if (open) menu(); }

  function menu() {
    const best = loadBest();
    stage.replaceChildren(
      el('p', {}, 'Pilih permainan:'),
      button(`Kartu Pasangan${best.memory ? ` (terbaik ${best.memory} langkah)` : ''}`, 'chip', memory),
      button(`Tebak Huruf Hijaiyah${best.quiz !== undefined ? ` (terbaik ${best.quiz}/10)` : ''}`, 'chip', quiz),
      button('Urutkan Rukun Islam', 'chip', () => order(newOrder('islam'), 'islam')),
      button('Urutkan Rukun Iman', 'chip', () => order(newOrder('iman'), 'iman')));
  }
  const back = () => button('Menu', 'chip', menu);

  function memory() {
    let m: Memory = newMemory(6);
    const info = el('p', { role: 'status' });
    const grid = el('div', { class: 'mini-grid' });
    const draw = () => {
      info.textContent = memoryDone(m) ? `Selesai dalam ${m.moves} langkah!${saveBest('memory', m.moves, true) ? ' Rekor baru.' : ''}` : `Langkah: ${m.moves}`;
      grid.replaceChildren(...m.cards.map((c) => {
        const b = button(c.open || c.matched ? c.face : '?', c.matched ? 'chip mini-card done' : 'chip mini-card', () => {
          m = flip(m, c.id); draw();
          if (m.locked) timer = setTimeout(() => { m = settle(m); draw(); }, 800);
        });
        if (c.kind === 'letter' && (c.open || c.matched)) { b.lang = 'ar'; b.dir = 'rtl'; b.classList.add('arabic'); }
        return b;
      }));
    };
    stage.replaceChildren(info, grid, back()); draw();
  }

  function quiz() {
    const qs: Question[] = newQuiz(10);
    let i = 0, score = 0;
    const show = () => {
      if (i >= qs.length) {
        const fresh = saveBest('quiz', score, false);
        return stage.replaceChildren(el('p', { role: 'status' }, `Skor ${score}/${qs.length}.${fresh ? ' Rekor baru.' : ''}`), button('Main lagi', 'chip', quiz), back());
      }
      const q = qs[i]!;
      const letter = el('p', { class: 'mini-letter arabic', lang: 'ar', dir: 'rtl' }, q.letter);
      const feedback = el('p', { role: 'status' }, `Soal ${i + 1}/${qs.length}`);
      const options = q.options.map((o, k) => button(o, 'chip', () => {
        if (options.some((x) => x.disabled)) return;
        options.forEach((x) => { x.disabled = true; });
        const ok = k === q.answer; if (ok) score++;
        feedback.textContent = ok ? 'Benar!' : `Kurang tepat. Jawabannya ${q.options[q.answer]}.`;
        timer = setTimeout(() => { i++; show(); }, 900);
      }));
      stage.replaceChildren(letter, feedback, ...options, back());
    };
    show();
  }

  function order(o: Order, kind: string) {
    let done = 0, wrong = 0;
    const info = el('p', { role: 'status' }, o.title);
    const list = el('ol', { class: 'mini-order' });
    const pool = el('div', { class: 'mini-pool' });
    const items = o.shuffled.map((v) => {
      const b = button(v, 'chip', () => {
        if (orderNext(o, done, v)) { done++; b.disabled = true; list.append(el('li', {}, v)); info.textContent = done === o.correct.length ? `Benar semua! Salah pilih ${wrong}x.` : `Berikutnya: urutan ke-${done + 1}`; }
        else { wrong++; info.textContent = 'Belum tepat, coba yang lain.'; }
      });
      return b;
    });
    void kind;
    pool.append(...items);
    stage.replaceChildren(info, list, pool, back());
  }
  return { toggleButton, panel, close: () => toggle(false), isOpen: () => !panel.hidden };
}
