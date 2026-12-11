// HANYA UNTUK E2E: server game ASLI; alamat Supabase diarahkan ke tiruan REST yang memakai PostgreSQL + RLS.
// Argumen ke-4 (opsional) = secret key tiruan untuk mengaktifkan arena. Stdin: "tp <userId> <x> <z> [y]" memindahkan pemain
// (menggantikan perjalanan jauh ke arena; gerak biasa sudah diuji terpisah).
import { createArenaService } from '../../server/src/arenaStore.ts';
import { startGameServer } from '../../server/src/server.ts';
import { createSupabaseBackend } from '../../server/src/supabase.ts';

const [supabaseUrl, origin, port, secret] = process.argv.slice(2) as [string, string, string, string | undefined];
const server = await startGameServer({
  backend: createSupabaseBackend({ url: supabaseUrl, key: 'sb_publishable_e2e' }), port: Number(port), origins: [origin],
  log: (text) => console.error(`  [server ${new Date().toISOString().slice(11, 23)}] ${text}`),
  ...(secret ? {
    arena: createArenaService({ url: supabaseUrl, secretKey: secret }),
    arenaTimings: { countdownMs: 1500, questionMs: 150_000, revealMs: 12_000, resultMs: 40_000 },
    arenaRetryMs: 1000,
  } : {}),
});
process.stdin.on('data', (data) => {
  for (const line of String(data).split('\n')) {
    const [command, userId, x, z, y] = line.trim().split(/\s+/);
    if (command !== 'tp') continue;
    const id = server.world.memberIdFor(userId!);
    const sim = id && server.world.simOf(id);
    if (sim) Object.assign(sim, { x: Number(x), z: Number(z), speed: 0, ...(y === undefined ? {} : { y: Number(y), vy: 0, grounded: true }) });
  }
});
console.log(`PORT ${server.port}`);
