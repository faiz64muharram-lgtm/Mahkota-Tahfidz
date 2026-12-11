# Server game MAHKOTA TAHFIDZ
Server WebSocket (Node.js + `ws`) untuk multiplayer. Server yang menentukan posisi pemain.

```
npm run dev:server     # dari folder paling atas; port 2567
npm run test -w apps/server
```
Cek hidup: http://localhost:2567/health

Konfigurasi Supabase dipinjam dari `apps/client/.env.local` (hanya nilai publik). Multiplayer biasa tidak perlu secret
key. **Arena** perlu `SUPABASE_SECRET_KEY` di `apps/server/.env` (hanya di sana; berkas client diabaikan). Opsi lain ada di
`.env.example`. Penjelasan: `docs/PHASE5.md` dan `docs/PHASE6.md`.
