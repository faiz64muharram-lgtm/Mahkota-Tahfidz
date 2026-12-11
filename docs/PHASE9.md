# Tambahan: Mading, Bundle Hifzh Points, dan Pet

(Ini permintaan tambahan di luar daftar fase di spesifikasi awal; Phase 8 — optimasi/keamanan/testing — belum dikerjakan; lanjutan ada di PHASE10.md.)

## Mading (10 foto, bisa Anda isi sendiri)
- Papan mading ada di Halaman Depan (zona "Mading", dekat jalan masuk dari gerbang, di kiri). Papannya menampilkan 10 slot foto; slot yang belum diisi menulis **"Foto belum diisi"**.
- Mendekat → tombol **"Lihat Demo Mading (E)"** membuka demo layar penuh: foto terisi diputar otomatis tiap 4 detik, bisa dijeda, ◀ ▶, dan strip 10 gambar kecil (klik untuk melompat). Jika belum ada foto yang diisi, demo menulis "Belum ada foto yang diisi di mading".
- **Cara mengisi** (`apps/client/public/assets/mading/`): taruh foto (jpg/png/webp/gif/avif), lalu edit `mading.json`:
  `{ "file": "promo.jpg", "title": "Promo Ramadhan", "caption": "Diskon 20%" }` pada slot yang diinginkan (urutan = nomor slot). Hanya nama berkas biasa; alamat internet / folder ditolak. Berkas yang tertulis tapi tidak ada akan menulis "Berkas foto tidak ditemukan (nama)".
- Tidak ada tabel database untuk mading; kontennya ikut ter-deploy bersama game. Gunakan foto yang Anda berhak tayangkan, dan perhatikan ukuran (disarankan <500 KB per foto).

## Bundle khusus (dibuka oleh Hifzh Points)
| Bundle | Syarat | Isi (ikhwan / akhwat) | Ciri |
|---|---|---|---|
| Santri Berprestasi | 100 poin | Koko, Peci, Tas / Gamis, Khimar, Tas | hijau zamrud + aksen perunggu, lambang di dada |
| Hafizh Muda | 200 poin | sama | biru malam + perak, lambang + selempang |
| Penjaga Al-Qur'an | 300 poin | sama | hitam-emas, lambang + selempang + pundak berlambang |
- Lokasi: layar **Ubah karakter → tab "Bundle"** (kartu bundle + tombol "Pakai bundle") dan item bundle juga muncul bertanda 🔒 di tab Atasan/Gamis/Penutup Kepala/Tas. Pemain bisa tetap mengganti warna item bundle; aksen tingkat tidak berubah.
- Satu kemenangan arena = 30 poin, jadi 100 / 200 / 300 poin ≈ 4 / 7 / 10 kemenangan.
- **Keamanan**: item bundle `is_free = false`. Pembukaan hanya lewat fungsi `claim_point_bundles()` yang menghitung total poin dari buku besar `hifzh_points` (yang hanya ditulis server). `save_character` (yang sudah ada) menolak item terkunci yang belum dimiliki, jadi client tidak bisa memakai bundle tanpa poin (diuji di SQL).
- Bila migration 008 belum dijalankan, tab Bundle menulis pesan jujur dan item bundle tetap terkunci.

## Pet hadiah misi
| Pet | Didapat dari misi harian |
|---|---|
| Kucing Santri | Juara Hari Ini (menang 1 pertandingan) |
| Merpati Putih | Sampai di Puncak (finish Parkour Utama) |
| Kelinci Taman | Pendaki Pemula (3 checkpoint) |
| Domba Kecil | Berani Bertanding (ikut 1 pertandingan) |
- Pet diberikan **sekali**, saat misi hadiahnya pertama kali selesai (diputuskan server lewat `quest_event`, bukan client).
- Pilih pet di **Ubah karakter → tab "Pet"** (tersimpan langsung, tidak perlu Confirm). Pet tampil mengikuti pemiliknya di dunia, juga terlihat oleh pemain lain (id pet dikirim server dari database; pemain yang kamu blokir tidak menampilkan petnya).
- Model hewan dibuat procedural, **tanpa mata** (aturan desain game berlaku juga untuk hewan) — placeholder, bukan kualitas final.

## Migration 008
`supabase/migrations/20261205000008_bundles_pets.sql` — aman diulang, hanya menambah: 15 baris `item_catalog`, tabel baru `pets` dan `player_pets` (RLS: hanya baca milik sendiri), kolom `characters.active_pet`, fungsi `claim_point_bundles`, `get_my_pets`, `set_active_pet`, dan versi baru `quest_event` (perilaku 007 sama, ditambah pemberian pet). Jalankan di SQL Editor Supabase **setelah 007**, lalu `supabase/bundles_check.sql` (semua baris true). Diuji di PostgreSQL lokal (bukan Supabase asli).
- Protokol game naik ke versi 4: pasang client dan server game bersamaan.

## Belum ada
Pratinjau bundle terkunci sebelum dibuka, pet yang bereaksi (duduk/tidur), model hewan berkualitas final, mini game, pencapaian, 4 course parkour lain, dan Phase 8.
