// Alamat server game. Tanpa VITE_GAME_SERVER_URL, hanya komputer sendiri yang dicoba.
export function gameServerUrl(configured: unknown, page: { hostname: string; protocol: string }): { url: string | null; problem?: string } {
  const value = typeof configured === 'string' ? configured.trim() : '';
  if (!value) {
    return page.hostname === 'localhost' || page.hostname === '127.0.0.1'
      ? { url: 'ws://localhost:2567' }
      : { url: null, problem: 'Server game belum diatur (VITE_GAME_SERVER_URL).' };
  }
  let parsed: URL;
  try { parsed = new URL(value); } catch { return { url: null, problem: 'VITE_GAME_SERVER_URL bukan alamat yang valid.' }; }
  if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return { url: null, problem: 'VITE_GAME_SERVER_URL harus diawali ws:// atau wss://.' };
  if (page.protocol === 'https:' && parsed.protocol !== 'wss:') return { url: null, problem: 'Halaman HTTPS memerlukan server wss://.' };
  return { url: parsed.href };
}
