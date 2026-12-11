/** Pesan error yang dikirim balik oleh Google/Supabase lewat URL, atau null. */
export function readOAuthError(href: string): string | null {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const get = (k: string) => url.searchParams.get(k) ?? hash.get(k);
  const code = get('error');
  if (!code) return null;
  if (code === 'access_denied') return 'Login dibatalkan atau akses ditolak.';
  return `Login gagal: ${get('error_description') ?? code}`;
}

export function cleanAuthParams(href: string): string {
  const url = new URL(href);
  for (const k of ['code', 'error', 'error_code', 'error_description']) url.searchParams.delete(k);
  if (/(^#|&)error=/.test(url.hash)) url.hash = '';
  return url.pathname + url.search + url.hash;
}

/** True bila halaman dibuka dari pengalihan login (membawa ?code=). */
export function hasAuthCode(href: string): boolean {
  return new URL(href).searchParams.has('code');
}

export const UNFINISHED_LOGIN = 'Login belum selesai. Coba lagi dari alamat yang sama dan browser yang sama, '
  + 'lalu pastikan alamat ini terdaftar di Supabase pada Authentication > URL Configuration > Redirect URLs.';
