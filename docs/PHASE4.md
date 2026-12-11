# Phase 4 tahap 1: menjelajahi pesantren

## Cara masuk
Lobi → **Masuk pesantren**. Selesai menonton cinematic pertama kali juga langsung masuk. **Lobi** untuk keluar.

## Kontrol
| Aksi | PC | HP |
|---|---|---|
| Jalan | WASD atau tombol panah | Joystick kiri (dorong sedikit = lebih pelan) |
| Lari | Tahan Shift (tombol Lari juga bisa dipakai) | Tombol **Lari** (nyala/mati) |
| Lompat | Spasi | Tombol **Lompat** |
| Kamera | Geser mouse | Geser layar di luar kontrol (bisa bersamaan dengan joystick) |
| Zoom | Scroll | Belum ada |

**Kembali ke awal** memindahkan karakter ke titik muncul.

## Isi dunia
Gerbang, halaman depan, masjid (terasnya bisa dinaiki), 4 asrama, kantin, lapangan, kolam, taman, bangku, pepohonan.
Nama area tampil di kiri atas. Kamera mendekat bila terhalang bangunan.

## Kode (`apps/client/src/world`)
| File | Isi |
|---|---|
| `map.ts` | Batas, tabrakan, titik muncul, nama area |
| `physics.ts` | Gerak dan tabrakan (fungsi murni, kelak bisa dipakai server) |
| `camera.ts` | Kamera orang ketiga |
| `input.ts` | Keyboard, mouse, sentuh |
| `models.ts`, `stage.ts` | Bentuk dunia dan render |

Bila memindahkan bangunan, ubah `map.ts` **dan** model (`cinematic/models.ts` atau `world/models.ts`).

## Belum ada
- Pemain lain, chat, emote, dan duduk di bangku sudah ditambahkan di Phase 5 (`PHASE5.md`).
- 5 tingkat parkour, NPC "ADMIN — FAIZ MUHARRAM", 10 arena tahfidz, dan NPC lain.
- Interior bangunan, berenang (kolam hanya pembatas), medan berbukit.
- Suara di dunia, minimap, quest, dan penyimpanan posisi: masuk lagi selalu dari titik muncul.
- Tidak ada perubahan database.

## Performa
Model masih placeholder. Dunia ±387 ribu segitiga dalam 39 draw call, digambar dua kali per frame (bayangan dan warna),
ditambah avatar. Belum ada LOD atau culling. **Frame rate belum diukur di GPU atau HP fisik**
(lingkungan tes tidak punya GPU). HP kelas bawah mungkin patah-patah.

## Daftar uji di perangkat Anda
| # | Langkah | Hasil benar | ✓ |
|---|---|---|---|
| 1 | Masuk pesantren di PC | Karakter sama dengan di lobi | |
| 2 | Jalan, lari, lompat, putar dan zoom kamera | Halus dan arahnya sesuai | |
| 3 | Tabrakkan ke tembok, pohon, asrama, kolam | Tidak tembus | |
| 4 | Jalan ke teras masjid | Naik ke teras | |
| 5 | Di HP: joystick sambil memutar kamera | Keduanya berfungsi bersamaan | |
| 6 | Pindah aplikasi saat berjalan, lalu kembali | Karakter tidak jalan sendiri | |
| 7 | Perhatikan kelancaran 5 menit di HP | Catat tipe HP dan apakah patah-patah | |
| 8 | Periksa wajah karakter dari dekat | Tidak ada mata | |
