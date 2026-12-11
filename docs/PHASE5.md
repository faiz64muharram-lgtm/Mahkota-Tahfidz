# Phase 5: multiplayer

## Cara menjalankan di komputer sendiri
1. Di folder `hifzh-world`: **`npm install` lagi** (ada paket baru untuk `apps/server`).
2. Terminal 1: `npm run dev` (halaman game, http://localhost:5173).
3. Terminal 2: `npm run dev:server` (server game, port 2567).
   Berhasil bila muncul `Server game MAHKOTA TAHFIDZ di port 2567`.
4. Login, lalu **Masuk pesantren**. Di kiri atas harus tertulis **Multiplayer: tersambung**.

Server membaca `SUPABASE_URL` dan publishable key dari `apps/client/.env.local`, jadi tidak ada konfigurasi baru.
`apps/server/.env` (contoh: `apps/server/.env.example`) hanya perlu bila ingin mengganti port atau origin.
**Server tidak memerlukan secret key / service_role, dan akan menolaknya.**

**Tidak ada migration baru.** Untuk memastikan tabel dan hak akses lengkap, jalankan `supabase/phase5_check.sql`
di SQL Editor (hanya membaca). Semua baris harus `true`.

Tanpa server, dunia tetap bisa dijelajahi sendirian dan statusnya tertulis apa adanya.

## Menguji dengan dua pemain
Butuh **dua akun Google**, masing-masing sudah punya karakter. Pakai dua profil browser, atau satu jendela biasa
dan satu jendela samaran. Dua tab di profil yang sama memakai sesi yang sama.
Satu akun hanya boleh satu koneksi: yang baru menggantikan yang lama.
Bila mode OAuth Google Anda masih *Testing*, akun kedua harus masuk daftar *Test users*.

## Kontrol tambahan
| Aksi | PC | HP |
|---|---|---|
| Roda emote | Q (angka 1–9 dan 0 memilih emote) atau tombol **Emote** | Tombol **Emote** |
| Chat | Enter untuk menulis dan mengirim, Esc untuk menutup | Tombol **Chat** |
| Duduk di bangku / berdiri | E | Tombol yang muncul |
| Daftar pemain, bisukan, blokir, laporkan | Tombol **Pemain** | sama |

Roda emote berisi 12 pilihan: Salam, Melambai, Menyapa, Hormat, Tepuk tangan, Berpikir, Tertawa, Senang, Sedih,
Menang, Duduk, dan Berdiri.

## Cara kerja
- Client mengirim token login sebagai pesan pertama. Server memeriksanya ke Supabase Auth, lalu membaca karakter
  dan sanksi **milik pemain itu sendiri** (RLS berlaku). ID akun tidak pernah dikirim ke pemain lain.
- **Server menentukan posisi.** Client hanya mengirim input (arah, lari, lompat, emote, duduk). Client memprediksi
  geraknya sendiri dengan fungsi yang sama (`world/actions.ts`), lalu mengoreksi bila server berbeda.
  Anggaran waktu di server mencegah mempercepat gerak dengan mengirim input lebih banyak.
- Pemain lain ditampilkan dengan interpolasi (tertunda ±150 ms). Yang digambar paling banyak 16 pemain dalam 55 m.
- Koneksi putus: client mencoba lagi (jeda 1 sampai 15 detik). Bila kembali dalam 60 detik, posisi dilanjutkan.
  Teks chat yang belum terkirim tetap ada di kotak tulis.
- Satu server = satu ruang, paling banyak 50 pemain.
- Server memakai library `ws`. Rencana awal (Colyseus) tidak dipakai; alasannya di `ARCHITECTURE.md`.

| File | Isi |
|---|---|
| `apps/client/src/net/` | Protokol, koneksi, prediksi/interpolasi, emote, filter kata |
| `apps/client/src/world/actions.ts` | Simulasi gerak dan aksi, dipakai client dan server |
| `apps/client/src/ui/worldSocial.ts` | Nama di atas kepala, chat, roda emote, daftar pemain |
| `apps/server/src/` | WebSocket, ruang, validasi pesan, akses Supabase |

## Moderasi
| Fitur | Perilaku |
|---|---|
| Filter kata | Kata kasar umum (Indonesia dan Inggris) diganti `***`. Filter sederhana, bisa diakali |
| Batas chat | 200 karakter, 5 pesan per 10 detik, jeda 0,6 detik, pesan sama berulang ditolak |
| Bisukan | Hanya di layar sendiri, berlaku selama sesi ini |
| Blokir | Disimpan di `user_blocks`. Chat tidak sampai ke dua arah, emote orang itu tidak ditampilkan. Buka blokir hanya bisa saat orangnya online |
| Laporkan | Disimpan di `player_reports`, maksimal 3 per 10 menit |

Belum ada panel moderator. Lihat laporan dan beri sanksi lewat SQL Editor Supabase:
```sql
select * from public.player_reports where status = 'open' order by created_at desc;

-- kind: 'mute' (tidak bisa chat) atau 'ban' (tidak bisa masuk multiplayer)
insert into public.sanctions (user_id, kind, reason, expires_at)
values ('UUID-PEMAIN', 'mute', 'alasan', now() + interval '1 day');
```
Sanksi diperiksa **saat pemain masuk**. Pemain yang sedang online baru terkena setelah tersambung ulang;
untuk berlaku segera, nyalakan ulang server.

## Diakses dari HP atau dihosting
Belum diuji. Yang perlu diatur:
- `VITE_GAME_SERVER_URL` di `apps/client/.env.local`, misalnya `ws://192.168.1.10:2567`.
  Tanpa nilai ini, hanya halaman di `localhost` yang mencoba menyambung.
- `CLIENT_ORIGIN` di `apps/server/.env` berisi alamat halaman game, misalnya `http://192.168.1.10:5173`.
- Jalankan halaman dengan `npm run dev -- --host`, dan daftarkan alamat itu di Redirect URLs Supabase.
  Login lewat alamat IP tanpa HTTPS belum dicoba.
- Hosting: halaman HTTPS wajib memakai server `wss://`. Server butuh proses Node yang berjalan terus
  (VPS atau layanan sejenis); hosting statis atau serverless tidak cukup.

## Yang sudah dan belum diuji
Diuji: dua client sungguhan lewat WebSocket ke server asli (`apps/server/tests`), dan dua halaman Chromium yang
menjalankan kode game asli (`npm run test:e2e`). **Supabase dan login Google di kedua tes itu tiruan.**

Belum diuji: Supabase asli, `npm install` (tes memakai `ws` 8.21.3 yang sudah ada di lingkungan pengembangan),
dua perangkat lewat jaringan nyata, beban banyak pemain, dan frame rate di GPU atau HP.

## Keterbatasan
- Emote sederhana karena rangka karakter belum punya siku. Misalnya *Berpikir* tidak sampai menyentuh dagu.
  Pada akhwat, tangan tidak diangkat tinggi, sehingga *Melambai* dan *Menyapa* tampak mirip.
  Duduk memakai bentuk pangkuan khusus.
- Empat bangku taman dipindahkan karena sebelumnya tertanam di petak bunga.
- Chat tidak disimpan. Pemain yang baru masuk tidak melihat pesan lama.
- Parkour, NPC, dan arena belum ada. Arena tahfidz dan Hifzh Points adalah Phase 6.

## Daftar uji di perangkat Anda
| # | Langkah | Hasil benar | ✓ |
|---|---|---|---|
| 1 | Dua akun masuk pesantren | Saling terlihat, nama di atas kepala, pakaian sesuai | |
| 2 | A jalan, lari, lompat | B melihat gerak yang sama | |
| 3 | Coba semua emote, duduk di bangku dan di tanah | Terlihat di layar lain, pakaian tidak tembus parah | |
| 4 | Chat dua arah, termasuk satu kata kasar | Sampai; kata kasar disensor | |
| 5 | B memblokir A, lalu membuka blokir | Chat A tidak sampai selama diblokir | |
| 6 | B melaporkan A | Baris muncul di `player_reports` | |
| 7 | Matikan server, tunggu, nyalakan lagi | Status berubah, lalu tersambung sendiri | |
| 8 | Akun A masuk dari browser lain | Yang lama diberi tahu dan berhenti | |
| 9 | Periksa wajah semua pemain dari dekat | Tidak ada mata | |
