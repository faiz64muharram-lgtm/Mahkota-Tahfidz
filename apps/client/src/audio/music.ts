// Pemutar musik dengan menu album. Berkas audio dimasukkan sendiri oleh pemilik game ke
// apps/client/public/assets/audio/music/<folder album>/ dan didaftarkan di music/playlist.json.
// Tidak ada yang diunduh dari internet dan tidak ada yang diputar otomatis: pemain memilih album sendiri.
import type { AudioSettings } from './settings.ts';

export interface Track { title: string; file: string; }
export interface Album { id: string; title: string; folder: string; tracks: Track[]; }
export const MUSIC_DIR = '/assets/audio/music/';
export const PLAYLIST_URL = `${MUSIC_DIR}playlist.json`;

const FILE = /^[\w][\w .()\-]{0,120}\.(mp3|ogg|m4a|wav|aac|opus|flac)$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Hanya nama berkas audio biasa yang diterima (tanpa jalur, tanpa alamat luar). */
export function parsePlaylist(data: unknown): Track[] {
  const list = (data as { tracks?: unknown })?.tracks;
  if (!Array.isArray(list)) return [];
  const tracks: Track[] = [];
  for (const item of list.slice(0, 200)) {
    const { title, file } = (item ?? {}) as { title?: unknown; file?: unknown };
    if (typeof file !== 'string' || !FILE.test(file)) continue;
    tracks.push({ title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : file.replace(/\.[^.]+$/, ''), file });
  }
  return tracks;
}

/** Daftar album tetap muncul di menu walau belum ada lagunya, supaya pemain tahu pilihannya. */
export function parseAlbums(data: unknown): Album[] {
  const list = (data as { albums?: unknown })?.albums;
  if (!Array.isArray(list)) return [];
  const albums: Album[] = [];
  for (const item of list.slice(0, 10)) {
    const a = (item ?? {}) as { id?: unknown; title?: unknown; folder?: unknown };
    if (typeof a.id !== 'string' || !SLUG.test(a.id) || typeof a.folder !== 'string' || !SLUG.test(a.folder)) continue;
    if (albums.some((x) => x.id === a.id)) continue;
    albums.push({ id: a.id, title: typeof a.title === 'string' && a.title.trim() ? a.title.trim().slice(0, 60) : a.id, folder: a.folder, tracks: parsePlaylist(item) });
  }
  return albums;
}

export type PlayerStatus = 'loading' | 'off' | 'stopped' | 'playing' | 'paused' | 'error';
export interface PlayerState {
  status: PlayerStatus; albums: Album[];
  /** -1 = tanpa musik */
  album: number; index: number; volume: number; muted: boolean; loop: AudioSettings['loop']; message: string;
}

export interface AudioLike {
  src: string; volume: number; muted: boolean; loop: boolean; currentTime: number;
  play(): Promise<void>; pause(): void;
  addEventListener(type: 'ended' | 'error', listener: () => void): void;
}

export function createMusic(deps: {
  settings: AudioSettings;
  onSettings(next: Partial<AudioSettings>): void;
  fetchPlaylist?: () => Promise<unknown>;
  createAudio?: () => AudioLike;
}) {
  const audio = (deps.createAudio ?? (() => new Audio() as unknown as AudioLike))();
  const listeners = new Set<(s: PlayerState) => void>();
  const state: PlayerState = {
    status: 'loading', albums: [], album: -1, index: 0, volume: deps.settings.murottalVolume, muted: deps.settings.murottalMuted, loop: deps.settings.loop, message: '',
  };
  audio.volume = state.volume; audio.muted = state.muted;
  const emit = () => listeners.forEach((l) => l({ ...state }));
  const set = (patch: Partial<PlayerState>) => { Object.assign(state, patch); emit(); };
  /** Hanya true saat ada berkas yang benar-benar dimuat; mengosongkan src memicu event error di browser. */
  let loaded = false;
  const clear = () => { loaded = false; audio.src = ''; };
  const tracks = () => state.albums[state.album]?.tracks ?? [];

  function load(index: number) {
    const album = state.albums[state.album]!;
    state.index = index;
    audio.src = `${MUSIC_DIR}${album.folder}/${encodeURIComponent(album.tracks[index]!.file)}`;
    audio.currentTime = 0;
    loaded = true;
  }
  async function start() {
    if (!tracks().length) return;
    try { await audio.play(); set({ status: 'playing', message: '' }); }
    catch { set({ status: 'error', message: 'Audio tidak bisa diputar. Periksa berkas dan format audionya.' }); }
  }
  const next = (step: 1 | -1) => { load((state.index + step + tracks().length) % tracks().length); return start(); };

  audio.addEventListener('ended', () => {
    if (state.loop === 'one') { audio.currentTime = 0; void start(); }
    else if (state.loop === 'all' || state.index < tracks().length - 1) void next(1);
    else set({ status: 'stopped' });
  });
  audio.addEventListener('error', () => { if (loaded && state.album >= 0) set({ status: 'error', message: 'Berkas audio tidak ditemukan atau formatnya tidak didukung browser.' }); });

  const api = {
    state: () => ({ ...state }),
    subscribe(listener: (s: PlayerState) => void) { listeners.add(listener); listener({ ...state }); return () => listeners.delete(listener); },
    async init() {
      try {
        const data = await (deps.fetchPlaylist ?? (async () => { const r = await fetch(PLAYLIST_URL, { cache: 'no-cache' }); if (!r.ok) throw new Error('playlist'); return r.json(); }))();
        state.albums = parseAlbums(data);
      } catch { state.albums = []; }
      // Musik selalu mulai MATI; pilihan terakhir hanya ditandai, tidak diputar.
      set({ status: 'off', album: -1, message: state.albums.length ? '' : 'Daftar album tidak ditemukan (music/playlist.json).' });
    },
    /** -1 = matikan musik. Memilih album memulai pemutaran (pemain baru saja menekannya). */
    async selectAlbum(i: number) {
      if (i < 0 || i >= state.albums.length) { audio.pause(); clear(); set({ album: -1, status: 'off', message: '' }); deps.onSettings({ album: null }); return; }
      const album = state.albums[i]!;
      deps.onSettings({ album: album.id });
      audio.pause(); state.album = i;
      if (!album.tracks.length) { clear(); return set({ status: 'stopped', index: 0, message: `Belum ada lagu di album ini. Masukkan berkas ke folder music/${album.folder}/ lalu daftarkan di playlist.json (lihat docs/PHASE7.md).` }); }
      load(0); set({ message: '' }); await start();
    },
    play: () => start(),
    pause() { if (state.status === 'playing') { audio.pause(); set({ status: 'paused' }); } },
    toggle() { return state.status === 'playing' ? (api.pause(), Promise.resolve()) : start(); },
    stop() { if (tracks().length) { audio.pause(); audio.currentTime = 0; set({ status: 'stopped' }); } },
    select(index: number) { if (index >= 0 && index < tracks().length) { load(index); return start(); } return Promise.resolve(); },
    next: () => (tracks().length ? next(1) : Promise.resolve()),
    previous: () => (tracks().length ? next(-1) : Promise.resolve()),
    setVolume(volume: number) { const v = Math.min(1, Math.max(0, volume)); audio.volume = v; set({ volume: v }); deps.onSettings({ murottalVolume: v }); },
    setMuted(muted: boolean) { audio.muted = muted; set({ muted }); deps.onSettings({ murottalMuted: muted }); },
    setLoop(loop: AudioSettings['loop']) { set({ loop }); deps.onSettings({ loop }); },
    dispose() { audio.pause(); clear(); listeners.clear(); },
  };
  return api;
}
export type Music = ReturnType<typeof createMusic>;
