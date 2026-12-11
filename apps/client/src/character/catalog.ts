// ID, slot, dan gender di sini HARUS sama dengan seed SQL (diuji di tests/character.test.ts).
import type { CharacterGender } from '../database/types.ts';

export type Slot = 'top' | 'bottom' | 'dress' | 'head' | 'bag' | 'footwear';
export interface Item {
  id: string; gender: CharacterGender | null; slot: Slot; label: string; color: string;
  /** Item bundle: terbuka otomatis bila total Hifzh Points pemain sudah cukup (dicek server). */
  unlockPoints?: number;
}
export interface Customization {
  gender: CharacterGender;
  outfit: Partial<Record<Slot, string>>;
  colors: Partial<Record<Slot, string>>;
}

export interface Bundle { id: string; points: number; name: string; tagline: string; main: string; headAkhwat: string; accent: string; }
/** Tiga bundle khusus: terbuka di 100, 200, dan 300 Hifzh Points. */
export const BUNDLES: readonly Bundle[] = [
  { id: 'b100', points: 100, name: 'Santri Berprestasi', tagline: 'Hijau zamrud dengan aksen perunggu', main: '#1f5c4a', headAkhwat: '#2c7a63', accent: '#b0733a' },
  { id: 'b200', points: 200, name: 'Hafizh Muda', tagline: 'Biru malam dengan selempang perak', main: '#233a63', headAkhwat: '#3a527f', accent: '#cfd6de' },
  { id: 'b300', points: 300, name: "Penjaga Al-Qur'an", tagline: 'Hitam beraksen emas, pundak berlambang', main: '#1d1a16', headAkhwat: '#3b3328', accent: '#e6bd4f' },
];

const item = (id: string, gender: Item['gender'], slot: Slot, label: string, color: string): Item =>
  ({ id, gender, slot, label, color });

const lockedItem = (id: string, gender: Item['gender'], slot: Slot, label: string, color: string, unlockPoints: number): Item =>
  ({ id, gender, slot, label, color, unlockPoints });

export const ITEMS: readonly Item[] = [
  item('koko_putih', 'ikhwan', 'top', 'Koko Putih', '#f3f0e8'),
  item('koko_hitam', 'ikhwan', 'top', 'Koko Hitam', '#23252b'),
  item('koko_modern', 'ikhwan', 'top', 'Koko Modern', '#2f6168'),
  item('kemeja_muslim', 'ikhwan', 'top', 'Kemeja Muslim', '#7d98b5'),
  item('celana_panjang', 'ikhwan', 'bottom', 'Celana Panjang', '#333a4a'),
  item('sarung', 'ikhwan', 'bottom', 'Sarung', '#1f6350'),
  item('peci', 'ikhwan', 'head', 'Peci', '#efeade'),
  item('songkok', 'ikhwan', 'head', 'Songkok', '#1c1b20'),
  item('sandal', 'ikhwan', 'footwear', 'Sandal', '#8a5530'),
  item('gamis', 'akhwat', 'dress', 'Gamis', '#8a4766'),
  item('gamis_modern', 'akhwat', 'dress', 'Gamis Modern', '#2f7570'),
  item('abaya', 'akhwat', 'dress', 'Abaya', '#2b2b35'),
  item('khimar', 'akhwat', 'head', 'Khimar', '#d9c2a0'),
  item('hijab_panjang', 'akhwat', 'head', 'Hijab Panjang', '#dcc4c8'),
  item('jilbab_syari', 'akhwat', 'head', "Jilbab Syar'i", '#46587a'),
  item('tas_santri', null, 'bag', 'Tas Santri', '#6b4a32'),
  // ---- Bundle khusus (terkunci sampai Hifzh Points cukup). Daftar harus sama dengan migration 008.
  ...BUNDLES.flatMap((b) => [
    lockedItem(`koko_${b.id}`, 'ikhwan', 'top', `Koko ${b.name}`, b.main, b.points),
    lockedItem(`peci_${b.id}`, 'ikhwan', 'head', `Peci ${b.name}`, b.main, b.points),
    lockedItem(`gamis_${b.id}`, 'akhwat', 'dress', `Gamis ${b.name}`, b.main, b.points),
    lockedItem(`khimar_${b.id}`, 'akhwat', 'head', `Khimar ${b.name}`, b.headAkhwat, b.points),
    lockedItem(`tas_${b.id}`, null, 'bag', `Tas ${b.name}`, b.main, b.points),
  ]),
];

export const isLocked = (i: Item, owned: ReadonlySet<string>) => i.unlockPoints !== undefined && !owned.has(i.id);
/** Item bundle di slot ini, untuk satu gender. */
export const bundleItemIds = (b: Bundle, g: CharacterGender): string[] =>
  g === 'ikhwan' ? [`koko_${b.id}`, `peci_${b.id}`, `tas_${b.id}`] : [`gamis_${b.id}`, `khimar_${b.id}`, `tas_${b.id}`];
/** Bundle yang item-nya terpasang di pakaian (id bundle) atau null. */
export const tierOf = (id: string | undefined): Bundle | undefined => (id ? BUNDLES.find((b) => id.endsWith(`_${b.id}`)) : undefined);

export const SLOT_LABEL: Record<Slot, string> = {
  top: 'Atasan', bottom: 'Bawahan', dress: 'Gamis', head: 'Penutup Kepala', bag: 'Tas', footwear: 'Alas Kaki',
};
export const SLOTS: Record<CharacterGender, readonly Slot[]> = {
  ikhwan: ['top', 'bottom', 'head', 'bag', 'footwear'],
  akhwat: ['dress', 'head', 'bag'],
};
const REQUIRED: Record<CharacterGender, readonly Slot[]> = { ikhwan: ['top', 'bottom'], akhwat: ['dress', 'head'] };
export const isRequired = (g: CharacterGender, s: Slot) => REQUIRED[g].includes(s);
/** Label pilihan "tidak dipakai" untuk slot opsional. */
export const NONE_LABEL: Partial<Record<Slot, string>> = { head: 'Tanpa peci', bag: 'Tanpa tas', footwear: 'Sepatu' };

export const SWATCHES = [
  '#f3f0e8', '#d9c2a0', '#dcc4c8', '#8a4766', '#7a2e35', '#6b4a32', '#b8863b', '#1f6350',
  '#2f7570', '#7d98b5', '#46587a', '#333a4a', '#5b4b7a', '#23252b',
] as const;

export const findItem = (id: string) => ITEMS.find((i) => i.id === id);
export const itemsFor = (g: CharacterGender, s: Slot) =>
  ITEMS.filter((i) => i.slot === s && (i.gender === null || i.gender === g));

const HEX = /^#[0-9a-fA-F]{6}$/;

export function equip(c: Customization, slot: Slot, id: string | null): Customization {
  const outfit = { ...c.outfit };
  const colors = { ...c.colors };
  if (id === null) {
    if (isRequired(c.gender, slot)) return c;
    delete outfit[slot];
    delete colors[slot];
  } else {
    const next = itemsFor(c.gender, slot).find((i) => i.id === id);
    if (!next || outfit[slot] === id) return c;
    outfit[slot] = id;
    colors[slot] = next.color; // item baru memakai warna aslinya
  }
  return { gender: c.gender, outfit, colors };
}

export function setColor(c: Customization, slot: Slot, color: string): Customization {
  if (!c.outfit[slot] || !HEX.test(color)) return c;
  return { ...c, colors: { ...c.colors, [slot]: color.toLowerCase() } };
}

export function defaultCustomization(gender: CharacterGender): Customization {
  const start: [Slot, string][] = gender === 'ikhwan'
    ? [['top', 'koko_putih'], ['bottom', 'celana_panjang'], ['head', 'peci']]
    : [['dress', 'gamis'], ['head', 'khimar']];
  return start.reduce((c, [s, id]) => equip(c, s, id), { gender, outfit: {}, colors: {} } as Customization);
}

/** Membersihkan data dari database: item tak dikenal dibuang, slot wajib diisi default. */
export function normalizeCustomization(gender: CharacterGender, outfit: unknown, colors: unknown): Customization {
  const record = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const base = defaultCustomization(gender);
  let result: Customization = { gender, outfit: {}, colors: {} };
  for (const slot of SLOTS[gender]) {
    const wanted = record(outfit)[slot];
    const valid = itemsFor(gender, slot).some((i) => i.id === wanted);
    const id = valid ? (wanted as string) : isRequired(gender, slot) ? base.outfit[slot]! : null;
    if (!id) continue;
    result = equip(result, slot, id);
    const color = record(colors)[slot];
    if (valid && typeof color === 'string') result = setColor(result, slot, color);
  }
  return result;
}

export function sameCustomization(a: Customization, b: Customization): boolean {
  return a.gender === b.gender && SLOTS[a.gender].every(
    (s) => a.outfit[s] === b.outfit[s] && a.colors[s]?.toLowerCase() === b.colors[s]?.toLowerCase());
}
