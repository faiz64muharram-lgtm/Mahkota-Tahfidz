export interface SupabaseConfig { url: string; publishableKey: string; }

export type EnvStatus =
  | { status: 'ok'; config: SupabaseConfig }
  | { status: 'not_configured'; missing: string[] }
  | { status: 'invalid'; errors: string[] };

type EnvRecord = Record<string, unknown>;

/** Klaim `role` dari key lama berbentuk JWT, atau null bila bukan JWT. */
function jwtRole(value: string): unknown {
  const payload = value.split('.')[1];
  if (!payload) return null;
  try {
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='));
    return (JSON.parse(json) as { role?: unknown }).role;
  } catch {
    return null;
  }
}

/** True bila nilainya terlihat seperti secret key / JWT service_role. */
export function isSecretKey(value: string): boolean {
  return value.startsWith('sb_secret_') || jwtRole(value) === 'service_role';
}

export function findLeakedSecrets(env: EnvRecord): string[] {
  return Object.entries(env)
    .filter(([k, v]) => k.startsWith('VITE_') && typeof v === 'string' && isSecretKey(v.trim()))
    .map(([k]) => k);
}

const read = (env: EnvRecord, key: string): string => {
  const v = env[key];
  return typeof v === 'string' ? v.trim() : '';
};

export function parseEnv(env: EnvRecord): EnvStatus {
  const url = read(env, 'VITE_SUPABASE_URL');
  // VITE_SUPABASE_ANON_KEY diterima sebagai nama lama.
  const key = read(env, 'VITE_SUPABASE_PUBLISHABLE_KEY') || read(env, 'VITE_SUPABASE_ANON_KEY');

  const missing: string[] = [];
  if (!url || url.includes('YOUR-PROJECT-REF')) missing.push('VITE_SUPABASE_URL');
  if (!key || key.includes('YOUR_KEY')) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  if (missing.length) return { status: 'not_configured', missing };

  const errors: string[] = [];
  let parsed: URL | null = null;
  try { parsed = new URL(url); } catch { errors.push('VITE_SUPABASE_URL bukan URL yang valid.'); }
  if (parsed) {
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
      errors.push('VITE_SUPABASE_URL harus memakai https.');
    }
    if (parsed.pathname !== '/') errors.push('VITE_SUPABASE_URL tidak boleh berisi path (tanpa /rest/v1).');
  }

  if (isSecretKey(key)) {
    errors.push('Itu SECRET key. Dilarang dipakai di frontend. Rotate key tersebut, lalu pakai Publishable key.');
  } else if (!key.startsWith('sb_publishable_') && jwtRole(key) !== 'anon') {
    // JWT "anon" adalah key publik versi lama; Supabase berencana menghentikannya mulai awal 2027.
    errors.push('Gunakan Publishable key (diawali sb_publishable_) atau anon key lama.');
  }

  if (errors.length || !parsed) return { status: 'invalid', errors };
  return { status: 'ok', config: { url: parsed.origin, publishableKey: key } };
}
