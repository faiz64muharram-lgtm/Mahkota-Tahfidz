// Mini game ringan. Murni latihan: tidak memberi Hifzh Points maupun XP dan tidak mengirim apa pun ke server.
// Isi hanya huruf hijaiyah dan urutan rukun (bukan teks ayat).
export const HIJAIYAH: readonly { letter: string; name: string }[] = [
  ['ا', 'Alif'], ['ب', 'Ba'], ['ت', 'Ta'], ['ث', 'Tsa'], ['ج', 'Jim'], ['ح', 'Ha'], ['خ', 'Kho'], ['د', 'Dal'], ['ذ', 'Dzal'],
  ['ر', 'Ro'], ['ز', 'Zai'], ['س', 'Sin'], ['ش', 'Syin'], ['ص', 'Shod'], ['ض', 'Dhod'], ['ط', 'Tho'], ['ظ', 'Zho'], ['ع', "'Ain"],
  ['غ', 'Ghain'], ['ف', 'Fa'], ['ق', 'Qof'], ['ك', 'Kaf'], ['ل', 'Lam'], ['م', 'Mim'], ['ن', 'Nun'], ['و', 'Waw'], ['ي', 'Ya'],
].map(([letter, name]) => ({ letter: letter!, name: name! }));

export const RUKUN_ISLAM = ['Syahadat', 'Salat', 'Zakat', 'Puasa Ramadan', 'Haji'] as const;
export const RUKUN_IMAN = ['Iman kepada Allah', 'Iman kepada malaikat', 'Iman kepada kitab-kitab', 'Iman kepada rasul', 'Iman kepada hari akhir', 'Iman kepada qada dan qadar'] as const;

export type Rng = () => number;
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

// ---- Kartu pasangan
export interface Card { id: number; pair: number; face: string; kind: 'letter' | 'name'; open: boolean; matched: boolean; }
export interface Memory { cards: Card[]; first: number | null; moves: number; locked: readonly [number, number] | null; }
export function newMemory(pairs = 6, rng: Rng = Math.random): Memory {
  const picked = shuffle(HIJAIYAH, rng).slice(0, pairs);
  const cards = shuffle(picked.flatMap((h, pair) => [{ pair, face: h.letter, kind: 'letter' as const }, { pair, face: h.name, kind: 'name' as const }]), rng)
    .map((c, id): Card => ({ ...c, id, open: false, matched: false }));
  return { cards, first: null, moves: 0, locked: null };
}
/** Membuka kartu. Dua kartu tak cocok dikunci terbuka sampai `settle` dipanggil (UI menunggu sebentar). */
export function flip(m: Memory, id: number): Memory {
  const c = m.cards[id];
  if (!c || c.open || c.matched || m.locked) return m;
  const cards = m.cards.map((x) => (x.id === id ? { ...x, open: true } : x));
  if (m.first === null) return { ...m, cards, first: id };
  const a = cards[m.first]!, b = cards[id]!;
  if (a.pair === b.pair && a.kind !== b.kind) return { cards: cards.map((x) => (x.pair === a.pair ? { ...x, matched: true } : x)), first: null, moves: m.moves + 1, locked: null };
  return { cards, first: null, moves: m.moves + 1, locked: [m.first, id] };
}
export const settle = (m: Memory): Memory => (m.locked ? { ...m, cards: m.cards.map((x) => (m.locked!.includes(x.id) ? { ...x, open: false } : x)), locked: null } : m);
export const memoryDone = (m: Memory): boolean => m.cards.every((c) => c.matched);

// ---- Tebak huruf
export interface Question { letter: string; options: string[]; answer: number; }
export function newQuiz(count = 10, rng: Rng = Math.random): Question[] {
  return shuffle(HIJAIYAH, rng).slice(0, count).map((h) => {
    const wrong = shuffle(HIJAIYAH.filter((x) => x.name !== h.name), rng).slice(0, 3).map((x) => x.name);
    const options = shuffle([h.name, ...wrong], rng);
    return { letter: h.letter, options, answer: options.indexOf(h.name) };
  });
}

// ---- Urutan rukun
export interface Order { title: string; correct: readonly string[]; shuffled: string[]; }
export function newOrder(kind: 'islam' | 'iman', rng: Rng = Math.random): Order {
  const correct = kind === 'islam' ? RUKUN_ISLAM : RUKUN_IMAN;
  let shuffled = shuffle(correct, rng);
  while (shuffled.every((v, i) => v === correct[i]) && correct.length > 1) shuffled = shuffle(correct, rng);
  return { title: kind === 'islam' ? 'Urutkan Rukun Islam' : 'Urutkan Rukun Iman', correct, shuffled };
}
/** Pilihan berikutnya benar bila sama dengan item urutan ke-`done`. */
export const orderNext = (o: Order, done: number, pick: string): boolean => o.correct[done] === pick;
