// Pembersih chat DASAR: daftar kata kasar. Bisa diakali; karena itu ada bisukan, blokir, dan laporkan.
const WORDS = [
  'anjing', 'anjir', 'anjg', 'bangsat', 'bajingan', 'babi', 'kontol', 'memek', 'pepek', 'ngentot', 'jancok', 'jancuk',
  'asu', 'goblok', 'tolol', 'bego', 'kampret', 'brengsek', 'tai', 'bacot', 'perek', 'lonte', 'sialan',
  'fuck', 'fucking', 'shit', 'bitch', 'asshole', 'bastard', 'dick',
];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
const squash = (w: string) => w.replace(/(.)\1+/g, '$1');
const BLOCKED = new Set(WORDS.map(squash));

function isBad(word: string): boolean {
  const clean = squash([...word.toLowerCase()].map((ch) => LEET[ch] ?? ch).join('').replace(/[^a-z]/g, ''));
  return BLOCKED.has(clean) || BLOCKED.has(clean.replace(/(mu|nya|lu|kau|lo)$/, ''));
}

/** Membuang karakter kontrol dan pembalik arah teks, merapikan spasi, lalu memotong. */
export function cleanText(text: string, max: number): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

export function censor(text: string): string {
  // Huruf yang dipisah satu-satu ("a n j i n g") digabung dulu.
  const joined = text.replace(/(?<![^\s])(?:[^\s][\s.\-_*]+){2,}[^\s](?![^\s])/g, (run) => {
    const merged = run.replace(/[\s.\-_*]/g, '');
    return isBad(merged) ? '***' : run;
  });
  return joined.split(' ').map((token) => {
    const word = token.replace(/^[.,?:;"'()]+|[.,?:;"'()!]+$/g, '');
    return word && isBad(word) ? token.replace(word, '***') : token;
  }).join(' ');
}
