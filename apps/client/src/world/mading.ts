// Papan mading: 10 slot foto yang diisi pemilik game (iklan / pengumuman). Data murni agar bisa diuji.
export const MADING = { x: -10, z: -16, /** tinggi pusat papan dari tanah */ y: 3.1, halfWidth: 2.7 };
export const MADING_SLOTS = 10;
export const MADING_DIR = '/assets/mading/';
export const MADING_URL = `${MADING_DIR}mading.json`;
export const EMPTY_TEXT = 'Foto belum diisi';

export interface MadingSlot { /** nama berkas di folder mading, null = belum diisi */ file: string | null; title: string; caption: string; /** alamat http(s) yang dibuka tombol Putar; null = tanpa link */ link: string | null; }

/** Hanya nama berkas gambar biasa di folder mading (tanpa jalur, tanpa alamat internet). */
const IMAGE = /^[\w][\w .()\-]{0,100}\.(jpg|jpeg|png|webp|gif|avif)$/i;

/** Hanya alamat http/https yang valid (menolak javascript:, data:, dsb.). Mengembalikan alamat bersih atau null. */
export function safeLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || v.length > 500) return null;
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
}
export const linkHost = (link: string) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** Selalu menghasilkan tepat 10 slot; entri kosong, rusak, atau tidak aman dianggap belum diisi. */
export function parseMading(data: unknown): MadingSlot[] {
  const list = (data as { photos?: unknown })?.photos;
  const items = Array.isArray(list) ? list : [];
  return Array.from({ length: MADING_SLOTS }, (_, i) => {
    const { file, title, caption, link } = (items[i] ?? {}) as { file?: unknown; title?: unknown; caption?: unknown; link?: unknown };
    const ok = typeof file === 'string' && IMAGE.test(file);
    return {
      file: ok ? file : null,
      title: ok && typeof title === 'string' ? title.trim().slice(0, 60) : '',
      caption: ok && typeof caption === 'string' ? caption.trim().slice(0, 200) : '',
      link: ok ? safeLink(link) : null,
    };
  });
}
export const photoUrl = (file: string) => `${MADING_DIR}${encodeURIComponent(file)}`;
export const filledSlots = (slots: readonly MadingSlot[]) => slots.flatMap((s, i) => (s.file ? [i] : []));

/** Indeks slot terisi berikutnya/sebelumnya (melingkar) dari `from`; null bila tidak ada yang terisi. */
export function nextFilled(slots: readonly MadingSlot[], from: number, step: 1 | -1): number | null {
  const filled = filledSlots(slots);
  if (!filled.length) return null;
  for (let k = 1; k <= slots.length; k++) {
    const i = (from + step * k + slots.length * 2) % slots.length;
    if (slots[i]!.file) return i;
  }
  return null;
}