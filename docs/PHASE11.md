# Phase 11 — Akun Admin (mode "cheat")

Hak admin **hanya** dari tabel `public.user_roles` (`admin` / `super_admin`). Bukan dari username, bukan dari NPC Faiz Muharram.
Server game membaca role itu dari database dengan token pemain sendiri; setiap perintah admin dicek ulang di server.

## Jadi admin
Jalankan di Supabase SQL Editor (setelah migration 009 dan 010):
```sql
update public.user_roles set role = 'super_admin'
 where user_id = (select id from auth.users where email = 'EMAIL_KAMU@gmail.com');
```
Lalu login ulang (atau muat ulang halaman) supaya server membaca role baru.

## Fitur (tombol **Admin** di atas layar dunia)
- Lari ×1/2/3/5/8, terbang (Spasi naik, C turun; tombol ▲▼ di HP), tembus dinding.
- Tak terlihat (hilang dari pemain lain) + **Mode Spectator** satu klik (cepat + terbang + tembus + tak terlihat).
- Kamera ikuti pemain lain (spectate), teleport ke tempat penting atau ke pemain, keluarkan (kick) pemain non-admin, pengumuman ke semua pemain.
- **Semua outfit, bundle 100/200/300, dan pet terbuka** otomatis saat buka Kustomisasi (`admin_unlock_all`).

## Batasan keamanan
- Tidak mengubah Hifzh Points, hasil pertandingan, jawaban, atau riwayat. Tidak memberi poin.
- Mode admin aktif = tidak bisa masuk arena, dan catatan parkour tidak dihitung (run direset).
- Kick tidak bisa ke sesama admin. Semua tindakan admin masuk `private.audit_log` (`admin_*`).
- Pemain biasa yang mengirim pesan admin ditolak server.
- Service Role Key tidak dipakai di mana pun.

## Migration
`supabase/migrations/20261209000010_admin_tools.sql` — hanya menambah fungsi `admin_audit` dan `admin_unlock_all`.

## Status uji
Lulus: typecheck, 83 unit test client, 52 test server (termasuk 5 test admin), test SQL (pemain biasa ditolak, audit hanya `admin_*`).
Belum diuji: tampilan panel admin di browser nyata dan multiplayer admin dengan dua browser (build Vite tidak bisa dijalankan di sini tanpa jaringan).

## Perbaikan tampilan (setelah uji di browser)
- **Mading & Papan Juara kini menempel di papan 3D**, bukan popup/overlay HTML. Isinya digambar ke canvas lalu jadi tekstur pada bidang di depan papan
  (`world/signTexture.ts`, `world/signModels.ts`, shader `uKind==5` di `studio/engine.ts`). Mading: foto polaroid dipaku di papan gabus; Papan Juara: 10 nama + poin.
  Tombol "Lihat Demo Mading" (slideshow) tetap ada; popup Papan Juara dihapus.
- **Tombol tidak tabrakan lagi**: tombol Suara dipindah ke bawah tombol Emote/Pemain (kanan atas); pada perangkat mouse + layar sentuh chat bergeser ke kanan joystick dan petunjuk keyboard disembunyikan.
- **Migration 007** (quest harian + XP) ada di `supabase/migrations/20261205000007_quests.sql` dan tersalin terpisah. Jalankan berurutan: 005, 006, 007, 008, 009, 010; lalu `supabase/quests_check.sql`.

## PP dan layar masuk
- PP game: `apps/client/public/pp.png` (juga dipakai sebagai `icon.png`/favicon, `apple-touch-icon.png`, dan `og:image`). File siap upload ada di luar project: `PP-Mahkota-Tahfidz.png` (persegi) dan `PP-Mahkota-Tahfidz-bulat.png`.
- Layar masuk tidak lagi memakai gambar logo kiriman lama; kartu menampilkan galeri tampilan dalam game yang bergantian tiap 4,5 detik (`public/assets/loading/`, daftar di `shots.json`, kode `ui/loadingShots.ts`). Gambar dirender dari dunia game sendiri. Mengganti/menambah gambar cukup edit `shots.json`.
