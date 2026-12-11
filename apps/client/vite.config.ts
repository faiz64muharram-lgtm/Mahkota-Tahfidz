import { defineConfig, loadEnv } from 'vite';
import { findLeakedSecrets } from './src/config/env.ts';

export default defineConfig(({ mode }) => {
  // Gagalkan dev/build bila ada secret di variabel VITE_ (semuanya ikut ke browser).
  const leaked = findLeakedSecrets(loadEnv(mode, process.cwd(), 'VITE_'));
  if (leaked.length) {
    throw new Error(`BERHENTI: secret key terdeteksi di ${leaked.join(', ')}. Hapus, lalu rotate key tersebut.`);
  }
  return { server: { port: 5173, strictPort: true }, preview: { port: 5173, strictPort: true } };
});
