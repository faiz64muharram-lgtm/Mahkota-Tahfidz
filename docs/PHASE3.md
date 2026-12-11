# Phase 3: cinematic "Hari Pertama Mondok"

## Alur
- Confirm karakter pertama kali → cinematic.
- Ditonton sampai akhir untuk pertama kali: **Masuk pesantren** (dunia, Phase 4). Dilewati atau diputar ulang: kembali ke lobi.
- Pemain yang sudah punya karakter tetapi belum pernah menonton (termasuk akun lama dari Phase 2) melihatnya satu kali.
- **Lewati cinematic** atau tombol di akhir menyimpan status. Setelah itu tidak diputar otomatis lagi,
  juga di perangkat lain, karena statusnya ada di database.
- Refresh, logout, atau tab ditutup di tengah jalan: status belum disimpan, jadi diputar lagi dari awal.
- Gagal menyimpan status: pemain tetap masuk lobi, diberi tahu, dan cinematic muncul lagi saat masuk berikutnya.
- **Putar ulang cinematic** di lobi tidak mengubah waktu tonton pertama.
- Perangkat tanpa WebGL2 atau konteks grafis hilang: langsung ke lobi dengan pesan, status tidak ditandai.

## Isi (±66 detik)
| Adegan | Isi |
|---|---|
| Perjalanan | Mobil berisi ayah, ibu, dan santri; dialog |
| Tiba di Pesantren | Masuk gerbang, berhenti di halaman depan |
| Perpisahan | Turun, nasihat ayah, pamit ibu, salam santri, orang tua naik mobil dan pergi |
| Hari Pertama | Santri berjalan ke gerbang dalam; kamera berpindah halus ke sudut pandang orang ketiga |

Santri memakai kustomisasi pemain. Dialog berupa teks (belum ada pengisi suara) dan tidak memuat teks ayat.
Suara angin, jalan, mesin, burung, langkah, pintu, dan nada tiba disintesis dengan Web Audio, tanpa file audio.
Browser dapat menahan suara sampai layar disentuh; tombolnya akan bertuliskan **Aktifkan suara**.

Dunia yang bisa dikendalikan dijelaskan di `PHASE4.md`.

## Kode
| File di `apps/client/src/cinematic` | Isi |
|---|---|
| `timeline.ts` | `sample(t)`: posisi mobil, pemeran, kamera, dan dialog sebagai fungsi murni |
| `cast.ts` | Pemeran, dibuat lewat `buildCharacter` (tanpa mata) |
| `models.ts` | Mobil dan lingkungan |
| `stage.ts` | Render WebGL2 memakai `studio/engine.ts` |
| `audio.ts` | Suara |

Animasi karakter ada di `character/pose.ts`; layar di `ui/cinematicScreen.ts`.

## Keterbatasan saat ini
- Model mobil, bangunan, pohon, dan karakter adalah **placeholder** bergaya sederhana, belum *stylized realistic*.
- Belum ada pose duduk: penumpang ditampilkan dengan badan bagian bawah dipotong di balik bodi mobil.
- Naik dan turun mobil disederhanakan; belum ada animasi menekuk badan.
- Animasi memakai sendi sederhana, tanpa skeleton dan simulasi kain.
- Cinematic tetap bergerak saat mode "kurangi gerakan" aktif; tombol Lewati selalu tersedia selama diputar.

## Database: tidak ada migration baru
`characters.cinematic_seen_at` dan RPC `mark_cinematic_seen()` sudah ada di migration Phase 1. RPC hanya mengubah
baris milik `auth.uid()` dan tidak menimpa waktu pertama.

Jalankan `supabase/phase3_check.sql` di SQL Editor (hanya membaca). Semua baris harus `lulus = true`.
Bila ada error atau `false`, jangan hapus apa pun; kirimkan hasilnya untuk dibuatkan migration perbaikan.

## Uji di Supabase asli
| # | Langkah | Hasil benar | ✓ |
|---|---|---|---|
| 1 | Akun baru: pilih karakter, Confirm | Cinematic diputar; santri sama dengan karakter yang dibuat | |
| 2 | Saat diputar, lihat `characters` | `cinematic_seen_at` kosong | |
| 3 | Refresh di tengah | Diputar dari awal | |
| 4 | Tonton sampai akhir, Masuk pesantren | `cinematic_seen_at` terisi; karakter bisa digerakkan | |
| 5 | Refresh, logout, login lagi | Langsung ke lobi | |
| 6 | Putar ulang cinematic, lalu Lewati | `cinematic_seen_at` tidak berubah | |
| 7 | Akun kedua (AKHWAT): Confirm, lalu Lewati | Hanya baris akun kedua yang terisi | |
| 8 | Dengarkan suara di PC dan HP | Terdengar; tombol Suara berfungsi | |
| 9 | HP, portrait dan landscape | Lancar; teks terbaca; tombol Lewati terlihat | |
| 10 | Periksa wajah semua karakter dari dekat | Tidak ada mata | |
