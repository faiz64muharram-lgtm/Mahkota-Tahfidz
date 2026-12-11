# Phase 7 (sebagian): Papan Juara, murottal, efek suara

## Status jujur
| Bagian | Status |
|---|---|
| 7a Papan Juara (10 besar Hifzh Points) | Selesai, lulus e2e browser dengan Postgres lokal (bukan Supabase asli) |
| 7b Pemutar musik (menu 3 album), efek suara sintetis, pengaturan suara | Selesai. Tes unit lulus; panel diperiksa di e2e. Suara sebenarnya TIDAK bisa saya dengar di lingkungan ini |
| 7c-1 Parkour utama (1 course, 3 checkpoint, timer, finish, rekor pribadi di database) | Selesai; jalur dibuktikan bisa dilalui oleh tes fisika; perlu migration 006 |
| 7c-2 NPC ADMIN — FAIZ MUHARRAM (tanpa mata, idle, dialog) | Selesai |
| 7c-3 Quest harian + XP (server-validated, migration 007) | Selesai |
| 7c-4 Pencapaian, mini game, 4 course parkour lain (Intermediate…Secret), papan rekor parkour di UI | BELUM dikerjakan |

## Papan Juara
- Papan besar di Halaman Masjid (x=0, z=20), terbaca dari jauh, menampilkan 10 besar dari `leaderboard(10)` (RPC yang sudah ada sejak Phase 6).
- Mendekat → tombol "Lihat Papan Juara (E)" membuka tampilan besar (Escape/latar menutup).
- Segar otomatis tiap 60 detik dan 1,5 detik setelah pertandingan tersimpan. Gagal memuat = pesan error (bukan daftar kosong palsu).
- Tidak ada migration baru.

## Musik (menu album)
- Menu **Suara → Musik**: *Tanpa musik* (bawaan) dan 3 album: **Album Muhammad Al-Muqit**, **Album Ahmed Bukhatir**, **Maher Zain**. Memilih album memutar album itu; *Tanpa musik* mematikannya.
- Game TIDAK membawa lagu dan tidak mengunduh apa pun. Taruh berkas milik Anda di `apps/client/public/assets/audio/music/<album>/` (`muhammad-al-muqit`, `ahmed-bukhatir`, `maher-zain`), lalu daftarkan di `music/playlist.json` pada `tracks` album tersebut. Hanya nama berkas biasa yang diterima. Pastikan Anda berhak memakai rekaman itu.
- Musik selalu mulai mati (tidak autoplay); volume awal 30%. Kontrol: Putar/Jeda, Stop, Sebelumnya/Berikutnya, Volume, Bisukan, Ulang, daftar lagu. Album tanpa lagu menampilkan pesan cara mengisinya.
- Murottal terpisah (spesifikasi awal) sudah digantikan menu ini sesuai permintaan; folder murottal dihapus.

## Efek suara
Dibuat dengan Web Audio (tanpa berkas): langkah, lompat, mendarat, klik, emote, burung, air kolam (makin dekat makin keras), menang/kalah/seri. Mulai berbunyi setelah pemain mengetuk/menekan tombol (aturan browser). Pengaturan (volume, aktif/mati, ulang, lagu terakhir) disimpan di localStorage sebagai kenyamanan per-perangkat.

## Parkour utama
- Lokasi: barat Halaman Masjid (zona "Parkour Utama"). Alas awal hijau di (-32, 10); 10 pijakan naik 0,7 m satu per satu (butuh lompat) menuju platform finish di ketinggian 7 m.
- Waktu mulai saat naik ke pijakan pertama. 3 checkpoint (bendera) harus disentuh BERURUTAN; finish hanya sah setelah ketiganya. Tombol "Ke checkpoint" memindahkan ke checkpoint terakhir yang sudah dicapai (server membatasinya). "Kembali ke awal" atau kembali ke alas awal mengulang dari nol.
- **Server yang menentukan**: posisi dihitung server (anti-teleport), kemajuan checkpoint/waktu/finish juga dihitung server dengan aturan yang sama (`world/parkour.ts`). Client hanya menampilkan. Waktu < 12 detik ditolak (tidak masuk akal).
- Hasil disimpan lewat `parkour_record` (hanya service_role) ke tabel `parkour_records` yang SUDAH ADA sejak migration 001 + `player_statistics.parkour_finishes`. Tidak ada tabel baru. Tanpa secret key server, parkour tetap bisa dimainkan tetapi HUD jujur menulis waktu tidak tersimpan.
- Protokol naik ke versi 3: client dan server game harus dipasang bersamaan.

## NPC ADMIN — FAIZ MUHARRAM
Berdiri di platform finish, memakai pembangun karakter yang sama dengan pemain (jadi tanpa mata, tanpa pengganti seperti kacamata/penutup), idle, menoleh ke pemain yang mendekat, dan menyapa: "MasyaAllah, akhirnya sampai juga! Selamat datang di puncak MAHKOTA TAHFIDZ." Nama tampil "ADMIN — FAIZ MUHARRAM" sebagai nama karakter saja. **NPC ini tidak punya hak admin apa pun**: tidak ada kode yang memberi izin berdasarkan NPC/nama; role admin tetap hanya dari database + server.

## Quest harian + XP
- Tombol **Quest** di atas layar membuka 4 quest harian: *Pendaki Pemula* (3 checkpoint, +20 XP), *Sampai di Puncak* (finish parkour, +50), *Berani Bertanding* (ikut 1 pertandingan, +30), *Juara Hari Ini* (menang 1 pertandingan, +40).
- Kemajuan dicatat **hanya oleh server game** (fungsi `quest_event`, hanya service_role) dari kejadian yang server saksikan sendiri: checkpoint yang dihitung server, finish yang tersimpan, dan pertandingan yang SUDAH tersimpan di database. Client tidak punya jalan untuk menambah kemajuan atau XP.
- XP masuk ke `player_statistics.xp` (level = 1 + XP/100), **terpisah total dari Hifzh Points** (fungsi ini tidak menyentuh `hifzh_points`; ada tes yang membuktikannya). Tiap quest selesai maksimal sekali per hari (reset 00.00 WIB sejak migration 011).
- Memerlukan **migration 007**: `supabase/migrations/20261205000007_quests.sql` (aman diulang, hanya menambah 4 baris katalog + 2 fungsi), lalu `supabase/quests_check.sql` (semua baris true). Tanpa migration ini panel menulis pesan jujur dan game tetap jalan.

## Migration 006
`supabase/migrations/20261205000006_parkour.sql` (aman dijalankan ulang, hanya menambah: baris kursus `utama`, fungsi `parkour_record` dan `get_parkour_leaderboard`). Jalankan di SQL Editor Supabase, lalu `supabase/phase7_check.sql` (semua baris harus true). Diuji di PostgreSQL lokal, bukan Supabase asli.

## Belum ada
Pencapaian, mini game (race, petak umpet, basket, bola, jelajah rahasia, kebun), 4 course parkour lain (Intermediate, Advanced, Extreme, Secret), tampilan papan rekor parkour (fungsi `get_parkour_leaderboard` sudah ada di database tetapi belum dipanggil UI), dan tangga/jembatan/bukit sebagai rintangan (course sekarang hanya pijakan).
