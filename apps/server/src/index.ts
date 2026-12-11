// Menjalankan server game: npm run dev:server
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDotenv, resolveConfig } from './config.ts';
import { startGameServer } from './server.ts';
import { createArenaService } from './arenaStore.ts';
import { createSupabaseBackend } from './supabase.ts';

const read = (relative: string) => {
  const path = fileURLToPath(new URL(relative, import.meta.url));
  return existsSync(path) ? parseDotenv(readFileSync(path, 'utf8')) : {};
};

try {
  const own = read('../.env');
  // Secret key hanya dari environment server atau apps/server/.env.
  const config = resolveConfig([process.env, own, read('../../client/.env.local')], [process.env, own]);
  config.warnings.forEach((w) => console.warn(w));
  const server = await startGameServer({
    backend: createSupabaseBackend(config), port: config.port, origins: config.origins,
    arena: config.secretKey ? createArenaService({ url: config.url, secretKey: config.secretKey }) : undefined,
  });
  console.log(`Server game MAHKOTA TAHFIDZ di port ${server.port}`);
  console.log(`Menerima halaman dari: ${config.origins.join(', ')}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void server.close().then(() => process.exit(0)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
