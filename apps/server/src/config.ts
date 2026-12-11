// Konfigurasi server. Bila belum diisi, dipinjam dari apps/client/.env.local (keduanya nilai publik).
import { parseEnv } from '../../client/src/config/env.ts';

export function parseDotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const match = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const raw = match[2]!;
    const quoted = /^(["'])(.*?)\1/.exec(raw);
    out[match[1]!] = quoted ? quoted[2]! : raw.replace(/\s+#.*$/, '');
  }
  return out;
}

export interface ServerConfig {
  url: string; key: string; port: number; origins: string[];
  /** Kosong = arena tidak aktif. */
  secretKey: string;
  warnings: string[];
}

/** secret key baru (sb_secret_...) atau JWT service_role lama. */
export function isSecretKey(value: string): boolean {
  if (/^sb_secret_[A-Za-z0-9_-]{8,}$/.test(value)) return true;
  const parts = value.split('.');
  if (parts.length !== 3) return false;
  try { return JSON.parse(Buffer.from(parts[1]!, 'base64url').toString()).role === 'service_role'; } catch { return false; }
}

/**
 * `sources` = nilai publik boleh dari mana saja. `secretSources` = HANYA environment server
 * dan apps/server/.env. Secret key tidak pernah dibaca dari berkas milik client.
 */
export function resolveConfig(
  sources: Record<string, string | undefined>[],
  secretSources: Record<string, string | undefined>[] = [],
): ServerConfig {
  const first = (...names: string[]) => {
    for (const source of sources) for (const name of names) { const v = source[name]?.trim(); if (v) return v; }
    return '';
  };
  // Aturan yang sama dengan client: secret key dan service_role DITOLAK.
  const env = parseEnv({
    VITE_SUPABASE_URL: first('SUPABASE_URL', 'VITE_SUPABASE_URL'),
    VITE_SUPABASE_PUBLISHABLE_KEY: first('SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'),
  });
  if (env.status === 'not_configured') throw new Error('Konfigurasi Supabase belum ada. Isi apps/client/.env.local atau apps/server/.env.');
  if (env.status === 'invalid') throw new Error(`Konfigurasi Supabase tidak valid: ${env.errors.join(' ')}`);
  const port = Number(first('PORT') || 2567);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT tidak valid.');
  const origins = (first('CLIENT_ORIGIN') || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
  const warnings: string[] = [];
  if (sources.some((s) => Object.entries(s).some(([k, v]) => k.startsWith('VITE_') && v && isSecretKey(v.trim())))) {
    throw new Error('Ada secret key pada variabel VITE_. Itu terkirim ke browser. Hapus, lalu buat secret key baru di dashboard Supabase.');
  }
  let secretKey = '';
  for (const source of secretSources) {
    secretKey = (source.SUPABASE_SECRET_KEY ?? source.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
    if (secretKey) break;
  }
  if (secretKey && !isSecretKey(secretKey)) {
    // Nilainya sengaja tidak ditampilkan.
    warnings.push('SUPABASE_SECRET_KEY bukan secret key / service_role. Arena tidak diaktifkan.');
    secretKey = '';
  }
  return { url: env.config.url, key: env.config.publishableKey, port, origins, secretKey, warnings };
}
