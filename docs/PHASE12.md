# Phase 12 — Quest WIB, 5 lintasan parkour, lantai atas asrama, kontrol HP, mini game

## Yang perlu kamu jalankan di Supabase (urut, setelah migration 010)
1. `supabase/migrations/20261210000011_quests_wib_rotating.sql` — reset quest tiap 00.00 WIB, 4 misi bonus, 2 bonus aktif bergilir per hari.
2. `supabase/migrations/20261210000012_parkour_courses.sql` — mendaftarkan 4 lintasan baru (hanya menambah baris; aman diulang).
Tanpa migration 012, finish di lintasan baru tetap terhitung di game tetapi rekornya tidak tersimpan (server mencatat "tidak tersimpan").

## Parkour (protokol 6)
Lintasan: Utama (barat), Zig-Zag Taman (pemula), Titian Sempit, Menara Spiral (menengah), Tantangan Akhir (sulit) — di sisi timur. Lintasan ditentukan otomatis dari pijakan pertama yang diinjak; server memakai `run.course`. Warna lengkung start/finish: hijau pemula, emas menengah, merah sulit. `tests/courses.test.ts` memeriksa tiap lompatan dapat dicapai (tinggi ≤ 0,8 m, jarak ≤ 70% jangkauan lari), tidak menabrak benda lain, dan checkpoint/finish.
Klien PROTOCOL 5 ditolak (versi berbeda): refresh halaman setelah deploy server.

## Asrama bertingkat
Lantai papan tiap 2,7 m, tangga di ujung +z (6 anak tangga × 0,45 m; asrama 3 lantai punya putaran balik ke lantai 3), ranjang/meja/lemari di tiap lantai. Fisika: `Box.bottom` (benda melayang) memungkinkan lewat di bawah lantai atas. Kamera di dalam gedung dibatasi langit-langit lantai pemain.

## Kontrol HP & optimasi
Cubit dua jari untuk zoom; resolusi render adaptif (`world/quality.ts`, 100% → 55%) turun otomatis saat tersendat dan naik lagi saat lancar. Belum diuji di perangkat HP sungguhan.

## Mini game
Tombol "Mini Game": Kartu Pasangan, Tebak Huruf Hijaiyah, Urutkan Rukun Islam/Iman. Murni latihan, tanpa XP/Hifzh Points, tanpa server; rekor terbaik hanya di localStorage perangkat. Tidak ada teks ayat.

## Tambahan (13 Des): ruang rahasia, renang, coba bundle
Jalankan juga `supabase/migrations/20261211000013_secret_room.sql` (tabel `player_secret_items` + fungsi `secret_claim`; hanya menambah). Server dan client harus di-deploy ulang bersama (PROTOCOL 7).

**Ruang rahasia di bawah kolam.** Di dasar kolam ada lubang tangga (sisi timur, tengah bak) menuju ruangan di bawah kolam dengan tiga relik: Sepatu Angin, Jimat Kilat, Mutiara Laut. Tiap relik bisa diklaim sekali per akun dan menambah kecepatan lari 10% (maksimal +30%). Klaim: client hanya mengirim `claimSecret`; server memeriksa posisi pemain di ruangan dekat relik dan bukan mode admin, lalu menulis lewat `secret_claim` (hanya service role); pemain hanya bisa membaca miliknya (RLS). Boost dihitung server dan dipakai di fisika bersama; boost tidak berlaku saat lintasan parkour sedang berjalan agar rekor adil. Tanpa secret key server atau tanpa migration 013, klaim ditolak dengan pesan jelas (tidak ada klaim palsu).
Fisika: `Box.bottom` (lewat di bawah) dan `noStand`; ruang rahasia kering (tidak memperlambat seperti air).

**Animasi renang.** Berenang gaya bebas saat bergerak di air, mengapung saat diam (`swim`/`tread`), terlihat juga oleh pemain lain.

**Coba bundle.** Bundle yang masih terkunci punya tombol "Coba dulu": hanya pratinjau di karakter, tidak tersimpan dan tidak membuka apa pun.

Belum teruji: klaim relik end-to-end lewat dua client dan database Supabase asli (yang teruji: fisika, server `canClaim`/boost, SQL `secret_claim`).
