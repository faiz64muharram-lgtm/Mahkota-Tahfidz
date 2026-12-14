import { defineConfig, loadEnv } from "vite";
import { findLeakedSecrets } from "./src/config/env.ts";

export default defineConfig(({ mode }) => {
  // Gagalkan dev/build bila ada secret di variabel VITE_.
  const leaked = findLeakedSecrets(loadEnv(mode, process.cwd(), "VITE_"));

  if (leaked.length) {
    throw new Error(`BERHENTI: secret key terdeteksi di ${leaked.join(", ")}. Hapus, lalu rotate key tersebut.`);
  }

  return {
    server: {
      port: 5173,
      strictPort: true,
    },

    preview: {
      host: "0.0.0.0",
      port: 8080,
      strictPort: true,
      allowedHosts: ["hifzhclient-production.up.railway.app", "mahkota-tahfidz.up.railway.app"],
    },
  };
});
