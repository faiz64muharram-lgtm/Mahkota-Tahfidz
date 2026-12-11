# MAHKOTA TAHFIDZ
*More Than a Game, A Journey of Faith.*

Status: **Phase 6** (login, kustomisasi karakter, cinematic mondok, dunia pesantren, multiplayer dengan emote dan
chat, serta 10 arena tahfidz 1v1 dengan Hifzh Points). Belum ada parkour, NPC, murottal/audio, atau mini game.

**Aturan desain wajib:** tidak ada karakter yang memiliki mata ([detail](docs/ARCHITECTURE.md#aturan-desain-wajib-karakter-tanpa-mata)).

- [Setup Supabase dan cara menguji](docs/SETUP_SUPABASE.md)
- [Phase 2: cara kerja dan daftar uji](docs/PHASE2.md)
- [Phase 3: cinematic dan daftar uji](docs/PHASE3.md)
- [Phase 4: dunia, kontrol, dan daftar uji](docs/PHASE4.md)
- [Phase 5: multiplayer, cara menjalankan, moderasi, dan daftar uji](docs/PHASE5.md)
- [Phase 6: arena tahfidz, bank soal, secret key server, dan daftar uji](docs/PHASE6.md)

## Menjalankan (Supabase sudah disiapkan)
1. Taruh `.env.local` Anda di **`apps/client/.env.local`** (bukan di folder paling atas), berisi
   `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Di folder `hifzh-world`: `npm install`, lalu `npm run dev` (Node.js 22.12+).
   Untuk multiplayer, buka terminal kedua: `npm run dev:server`.
3. Buka http://localhost:5173. Alamat ini harus terdaftar di Redirect URLs Supabase (`http://localhost:5173/**`).
- [Arsitektur, roadmap, kebutuhan asset](docs/ARCHITECTURE.md)

## Struktur
```
apps/client/src/{config,auth,database}   env, login, akses data
apps/client/src/character                katalog item dan model karakter modular
apps/client/src/studio                   engine WebGL2 bersama dan studio karakter
apps/client/src/cinematic                timeline, pemeran, model, panggung, dan suara cinematic
apps/client/src/world                    peta, fisika, aksi, kamera, kontrol, dan renderer dunia
apps/client/src/net                      protokol, koneksi, prediksi/interpolasi, emote, filter kata
apps/client/src/{app,ui,scene}           alur, layar, latar landing (Three.js)
apps/client/{tests,e2e}                  unit test dan uji alur di browser
apps/server/                             server game multiplayer
supabase/                                migration, tes keamanan, skrip pemeriksaan
```

## Status pengujian (30 Nov 2026)
Registry package tidak dapat diakses di lingkungan pengembangan: `three`, `vite`, dan `@supabase/supabase-js` tidak ter-install,
dan tidak ada project Supabase yang tersambung di sana.

| Bagian | Status |
|---|---|
| Unit test client | 43/43 lulus (termasuk penjaga aturan tanpa mata) |
| Test server game (dua client lewat WebSocket sungguhan; Supabase ditiru) | 20/20 lulus |
| Migration + RLS di PostgreSQL 16 dengan tiruan Supabase | 80 pemeriksaan lulus, mode grant otomatis dan eksplisit |
| Alur penuh di Chromium (kode game asli + PostgreSQL; SDK dan Google ditiru) | 42/42 skenario lulus, termasuk dua pemain, keyboard, mouse, sentuhan tiruan, dan tata letak layar HP |
| Suara cinematic terdengar dengan benar | **Belum diuji** (belum pernah didengarkan) |
| Multiplayer dengan Supabase asli, jaringan nyata, atau banyak pemain | **Belum diuji** |
| Studio WebGL2: animasi idle, jeda, pemulihan context lost | Lulus (render tanpa GPU) |
| Typecheck strict | Lulus kecuali tipe dari `supabase-js` dan `ws` (di-stub) dan `landingScene.ts` |
| `npm install`, `npm run build`, Supabase asli, login Google asli | **Belum diuji** |
| Latar landing Three.js | **Belum pernah dijalankan** |
| Performa di HP fisik | **Belum diuji** |
