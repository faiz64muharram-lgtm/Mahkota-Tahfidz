# Phase 6: arena tahfidz dan Hifzh Points

Sepuluh arena 1 lawan 1 "sambung ayat" (Juz 28, 29, 30). Pemenang mendapat 30 Hifzh Points.
**Semua penilaian terjadi di server game.** Browser hanya mengirim: masuk arena, teks jawaban, keluar.

## Yang perlu Anda siapkan (urut)
1. **Migration baru** `supabase/migrations/20261130000005_arena.sql`. Jalankan isinya di SQL Editor Supabase.
   Aman diulang, tidak menghapus apa pun (hanya menambah kolom `answer_plain` dan fungsi).
2. **Bank soal** dari teks Qur'an resmi. Saya tidak mengetik ayat sama sekali; Anda mengunduhnya sendiri:
   1. Buka https://tanzil.net/download/ lalu unduh dua berkas, keduanya dengan *Output: Text (with aya numbers)*:
      - Quran Text Type **Simple**, dan
      - Quran Text Type **Simple (Clean)**.
      Biarkan opsi tanda baca lain (pause marks, sajdah, rub-el-hizb) **mati** supaya soal bersih.
   2. Di folder `hifzh-world`: `npm run soal -- simple.txt simple-clean.txt` (sesuaikan nama/jalur berkas).
      Hasilnya `supabase/local/question_bank.sql` (tidak ikut git, berisi jawaban, jangan dibagikan).
      Skrip berhenti dengan pesan jelas bila berkas tidak lengkap atau kedua berkas saling berbeda.
   3. Jalankan isi `question_bank.sql` di SQL Editor Supabase.
3. **Secret key khusus server.** Di Supabase: Project Settings > API Keys > buat *secret key* (`sb_secret_...`).
   Taruh **hanya** di `apps/server/.env`:
   ```
   SUPABASE_SECRET_KEY=sb_secret_...
   ```
   Jangan di `apps/client/.env.local`, jangan di variabel `VITE_...`, jangan di-commit. Server membaca key ini hanya dari
   environment server atau `apps/server/.env`, tidak pernah mencetaknya, dan menolak key yang bukan secret key.
   Tanpa key ini arena nonaktif dengan alasan yang tertulis di layar; fitur multiplayer lain tetap jalan.
4. Jalankan `supabase/phase6_check.sql` di SQL Editor (hanya membaca). Semua baris harus `true`
   (baris bank soal baru `true` setelah langkah 2).
5. `npm install` (tidak ada paket baru), lalu `npm run dev` dan `npm run dev:server`.
   Di terminal server harus muncul `Arena aktif.` Bila muncul `Arena belum aktif: ...`, alasannya tertulis.

## Aturan pertandingan (keputusan saya; mudah diubah di `apps/server/src/arena.ts`)
- Pemain masuk ke dalam salah satu dari 10 area berpagar (gerbang di sisi selatan), lalu tekan **Duduk di Arena N**.
  Dua pemain di arena yang sama memulai pertandingan otomatis.
- 5 ronde, minimal satu soal dari tiap juz. Hitung mundur 4 dtk, 45 dtk per soal, jawaban dibuka 7 dtk.
- Soal **pilihan ganda A–D**: potongan awal satu ayat (ayat pertama tiap surah dilewati karena berisi basmalah),
  pemain memilih lanjutan yang benar dari 4 pilihan. Satu pilihan adalah lanjutan asli ayat itu; tiga pengecoh adalah
  lanjutan **asli dari ayat lain di juz yang sama** dengan panjang kata mirip (diambil database dari bank soal, tidak
  ada teks karangan). Urutan A–D diacak server per soal. Setiap soal punya juz, surah, dan nomor ayat; nomor ayat dan
  penanda jawaban benar baru dikirim **setelah** ronde ditutup (teks pilihan memang terkirim, tetapi tanpa penanda benar).
- Satu kali kirim per ronde (pilih, lalu tekan **Kirim jawaban**). Pilihan di luar A–D ditolak server.
- Pemenang: jawaban benar terbanyak, lalu total waktu jawaban benar tersingkat, lalu total waktu tersingkat. Sama persis = seri.
  Tanpa satu pun jawaban benar = seri. Seri dan yang kalah tidak mendapat poin.
- Keluar atau tidak kembali dalam 20 dtk setelah putus: lawan menang dan dapat 30 **hanya bila** sudah punya minimal
  satu jawaban benar; bila tidak, pertandingan dibatalkan tanpa poin (mencegah poin gratis). Dua-duanya hilang: dibatalkan.
- Hasil dan poin baru ditampilkan **setelah** database mengonfirmasi tersimpan (dicoba ulang 4 kali).
  Bila gagal, layar jujur menyebut hasil tidak tersimpan dan tidak ada poin.
- Di HP, pertandingan hanya bisa dimainkan **landscape**. Bila layar tegak, panel diganti permintaan "Miringkan HP kamu" (waktu soal tetap berjalan; ada tombol keluar).
- Peringkat dan riwayat ada di lobi (**Peringkat & riwayat**); poin dihitung database (`get_my_hifzh_points`).

## Keamanan
- Client tidak bisa mengirim benar/salah, skor, pemenang, atau poin. Pesan arena divalidasi (tipe, rentang, panjang)
  dan dibatasi 12 aksi per 10 detik. Posisi pemain di arena dicek server; kursi hanya bisa dilepas oleh server.
- Fungsi `arena_*` hanya bisa dipanggil `service_role` (secret key); pemain biasa ditolak (diuji).
- Bank soal ada di schema `private`; tidak terbaca lewat Data API.
- Satu akun tidak bisa melawan dirinya sendiri (dicegah server).
- Server memakai asumsi **satu proses**. Memulai ulang server membatalkan pertandingan yang tertinggal.

## Sumber teks dan lisensi
Teks: **Tanzil Project (https://tanzil.net)**, ditampilkan apa adanya (tidak diubah) bersama tautan sumber di layar
pertandingan. Halaman unduhnya menyebut teks boleh disalin/disebarkan apa adanya selama sumbernya jelas dan tidak diubah;
FAQ Tanzil juga menyebut sumber dayanya untuk keperluan **non-komersial**. Baca ketentuan terbarunya di
https://tanzil.net/docs/text_license sebelum rilis, terutama bila game akan dimonetisasi.
Penilaian harakat/hamzah sebaiknya ditinjau oleh pengajar Al-Qur'an sebelum dipakai serius.

## Batasan yang jujur
- Importer **belum diuji dengan berkas Tanzil asli**; diuji dengan teks buatan (huruf acak, bukan Al-Qur'an). Bila format
  berkas Anda berbeda, skrip berhenti dengan pesan, bukan membuat soal diam-diam.
- Belum diuji di Supabase, Google Login, atau `npm install` asli. E2E memakai PostgreSQL lokal + RLS asli dan server game asli.
- Tidak ada cara mencegah pemain membuka mushaf di luar game. Waktu per soal dan larangan tempel hanya mengurangi.
- Waktu jawaban ikut dipengaruhi latensi jaringan. Dua akun yang bersekongkol untuk menambang poin belum dibatasi.
- Pilihan ganda lebih mudah daripada mengetik: pemain bisa menebak (peluang 25%) dan pengecoh bisa saja mirip ayat yang
  dihafal orang lain. Bila terlalu mudah, naikkan jumlah ronde atau kurangi waktu per soal.
- Belum ada: parkour, NPC Faiz Muharram, murottal/audio, mini game, quest (Phase 7+).

## Daftar uji dengan dua akun
1. Dua browser (dua profil), dua akun Google, keduanya **Masuk pesantren**; masing-masing tertulis *Multiplayer: tersambung*.
2. Jalan ke kawasan arena di selatan (belakang kolam/taman, sepanjang z ≈ 80–100). Masuk lewat gerbang Arena 1.
3. Keduanya tekan **Duduk di Arena 1**. Pertandingan mulai. Pilih A–D lalu kirim; jawaban benar baru ditandai setelah ronde ditutup.
4. Setelah selesai: pemenang melihat `+30 Hifzh Points`; di lobi poin bertambah dan peringkat/riwayat terisi.
5. Coba: keluar di tengah (perlu dua kali tekan), tutup tab salah satu, refresh dalam 20 detik (kembali ke kursi).
