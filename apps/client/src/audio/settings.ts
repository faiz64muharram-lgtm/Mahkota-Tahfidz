// Pengaturan suara pemain. Disimpan di browser (kenyamanan per perangkat), bukan data penting.
export interface AudioSettings {
  sfxOn: boolean;
  /** 0–1 */
  sfxVolume: number;
  /** 0–1. Murottal sengaja mulai pelan. */
  murottalVolume: number;
  murottalMuted: boolean;
  loop: 'off' | 'one' | 'all';
  /** Album terakhir yang dipilih (id). Hanya mengingat pilihan; tidak memutar otomatis. */
  album: string | null;
}

export const DEFAULT_AUDIO: AudioSettings = { sfxOn: true, sfxVolume: 0.7, murottalVolume: 0.3, murottalMuted: false, loop: 'all', album: null };
const KEY = 'hifzh.audio.v1';
const clamp = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

export function parseSettings(raw: string | null): AudioSettings {
  try {
    const v = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return {
      sfxOn: typeof v.sfxOn === 'boolean' ? v.sfxOn : DEFAULT_AUDIO.sfxOn,
      sfxVolume: clamp(v.sfxVolume, DEFAULT_AUDIO.sfxVolume),
      murottalVolume: clamp(v.murottalVolume, DEFAULT_AUDIO.murottalVolume),
      murottalMuted: typeof v.murottalMuted === 'boolean' ? v.murottalMuted : DEFAULT_AUDIO.murottalMuted,
      loop: v.loop === 'off' || v.loop === 'one' || v.loop === 'all' ? v.loop : DEFAULT_AUDIO.loop,
      album: typeof v.album === 'string' && /^[\w-]{1,40}$/.test(v.album) ? v.album : null,
    };
  } catch { return { ...DEFAULT_AUDIO }; }
}

export function loadSettings(): AudioSettings {
  try { return parseSettings(localStorage.getItem(KEY)); } catch { return { ...DEFAULT_AUDIO }; }
}
export function saveSettings(settings: AudioSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* penyimpanan diblokir: pengaturan hanya berlaku sesi ini */ }
}
