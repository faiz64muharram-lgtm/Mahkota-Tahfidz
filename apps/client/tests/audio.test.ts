import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlaylist, parseAlbums, createMusic, type AudioLike } from '../src/audio/music.ts';
import { parseSettings, DEFAULT_AUDIO } from '../src/audio/settings.ts';

function fakeAudio() {
  const handlers: Record<string, () => void> = {};
  const a = { src: '', volume: 1, muted: false, loop: false, currentTime: 0, plays: 0, failPlay: false,
    async play() { if (a.failPlay) throw new Error('blocked'); a.plays++; }, pause() {},
    addEventListener(t: string, l: () => void) { handlers[t] = l; } };
  return { a: a as unknown as AudioLike & typeof a, handlers };
}
const data = { albums: [
  { id: 'a', title: 'A', folder: 'a', tracks: [{ title: 'A1', file: 'a1.mp3' }, { title: 'A2', file: 'a2.ogg' }] },
  { id: 'b', title: 'B', folder: 'b', tracks: [] },
] };
const make = (a: AudioLike, saved: unknown[] = []) => createMusic({ settings: DEFAULT_AUDIO, onSettings: (p) => saved.push(p), fetchPlaylist: async () => data, createAudio: () => a });
test('playlist: hanya nama berkas audio biasa yang diterima', () => {
  const list = parsePlaylist({ tracks: [
    { title: 'ok', file: 'juz30.mp3' }, { file: '../x.mp3' }, { file: 'https://evil.com/a.mp3' },
    { file: 'a/b.mp3' }, { file: 'file.exe' }, { file: 5 }, null,
  ] });
  assert.deepEqual(list.map((t) => t.file), ['juz30.mp3']);
  assert.deepEqual(parsePlaylist(null), []);
  assert.deepEqual(parsePlaylist({ tracks: 'x' }), []);
});

test('pengaturan: nilai rusak jatuh ke default, volume dibatasi 0–1', () => {
  assert.deepEqual(parseSettings(null), DEFAULT_AUDIO);
  assert.deepEqual(parseSettings('{{'), DEFAULT_AUDIO);
  const s = parseSettings(JSON.stringify({ murottalVolume: 9, sfxVolume: -3, loop: 'x', sfxOn: 'y' }));
  assert.equal(s.murottalVolume, 1); assert.equal(s.sfxVolume, 0); assert.equal(s.loop, DEFAULT_AUDIO.loop); assert.equal(s.sfxOn, true);
  assert.ok(DEFAULT_AUDIO.murottalVolume <= 0.4);
});


test('album: id/folder harus slug aman, album kosong tetap ada di menu', () => {
  const albums = parseAlbums({ albums: [
    { id: 'ok', folder: 'ok', tracks: [{ file: 'x.mp3' }] }, { id: '../x', folder: 'x' }, { id: 'y', folder: 'a/b' }, { id: 'ok', folder: 'dup' }, { id: 'kosong', folder: 'kosong' },
  ] });
  assert.deepEqual(albums.map((a) => a.id), ['ok', 'kosong']);
  assert.equal(albums[1]!.tracks.length, 0);
  assert.deepEqual(parseAlbums(null), []);
});

test('musik: mulai MATI dan tidak autoplay; memilih album memutar dari folder album', async () => {
  const { a, handlers } = fakeAudio(); const saved: unknown[] = [];
  const m = make(a, saved); await m.init();
  assert.equal(m.state().status, 'off'); assert.equal(m.state().album, -1); assert.equal(a.plays, 0);
  await m.selectAlbum(0);
  assert.equal(m.state().status, 'playing'); assert.match(a.src, /\/music\/a\/a1\.mp3$/);
  assert.deepEqual(saved.at(-1) ?? {}, saved.find((p) => (p as { album?: string }).album === 'a'));
  await m.next(); assert.match(a.src, /a2\.ogg$/);
  handlers.ended!(); assert.match(a.src, /a1\.mp3$/);
  m.setLoop('off'); await m.select(1); handlers.ended!(); assert.equal(m.state().status, 'stopped');
  m.pause(); m.setVolume(5); assert.equal(a.volume, 1); m.setMuted(true); assert.equal(a.muted, true);
  await m.selectAlbum(-1); assert.equal(m.state().status, 'off'); assert.equal(m.state().album, -1);
});

test('musik: album tanpa lagu → pesan jujur, tidak memutar', async () => {
  const { a } = fakeAudio(); const m = make(a); await m.init();
  await m.selectAlbum(1);
  assert.equal(a.plays, 0); assert.match(m.state().message, /Belum ada lagu/);
});

test('musik: browser menolak play → error jujur', async () => {
  const { a } = fakeAudio(); a.failPlay = true; const m = make(a); await m.init();
  await m.selectAlbum(0); assert.equal(m.state().status, 'error');
});
