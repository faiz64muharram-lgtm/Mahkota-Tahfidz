# Phase 2: pilih dan kustomisasi karakter

## Alur
Login → (belum punya karakter) pilih IKHWAN/AKHWAT → Lemari Santri → **Confirm** → cinematic (Phase 3) → lobi.
Pemain yang sudah punya karakter dan sudah menonton cinematic langsung masuk lobi; **Ubah karakter** membuka lagi layar pilihan.
Draf hanya ada di memori. Yang tersimpan hanyalah hasil Confirm.

- **Reset**: kembali ke karakter tersimpan (bila gendernya sama), selain itu ke pakaian awal. Database tidak berubah sampai Confirm.
- Memilih item baru memakai warna asli item tersebut, lalu bisa diganti.
- Pemain boleh berganti gender; Confirm menimpa karakter lama (ada peringatan di layar).

## Database: tidak ada migration baru
| Data | Lokasi |
|---|---|
| User ID | `characters.user_id` |
| Gender / karakter yang dipilih | `characters.gender` |
| Outfit | `character_customizations.outfit` (`top`, `bottom`, `dress`) |
| Aksesori | `character_customizations.outfit` (`head`, `bag`, `footwear`) |
| Warna | `character_customizations.colors` |
| Status selesai | baris ada di kedua tabel; waktunya di `characters.confirmed_at` |

Penulisan hanya lewat RPC `save_character`, yang memakai `auth.uid()` (client tidak mengirim ID pemain),
memvalidasi item per gender, dan menyimpan kedua tabel dalam satu transaksi. RLS membatasi baca ke baris sendiri.

**Jalankan `supabase/phase2_check.sql`** di SQL Editor (hanya membaca). Semua baris harus `lulus = true`.
- Bila semuanya true: tidak ada SQL lain yang perlu dijalankan.
- Bila error "relation does not exist": migration Phase 1 belum dijalankan; ikuti `SETUP_SUPABASE.md` langkah 8.
- Bila ada yang false: jangan hapus apa pun; kirimkan hasilnya untuk dibuatkan migration perbaikan.
- Bila Anda sudah punya tabel sendiri dengan nama sama tetapi kolom berbeda, jangan jalankan migration; kirimkan strukturnya dulu.

## Preview 3D
`src/studio/` adalah renderer WebGL2 kecil tanpa dependensi, khusus studio karakter.
Karakter (`src/character/buildCharacter.ts`) dibuat sebagai data mesh murni per bagian dan per sendi, terpisah dari renderer.
Ini **placeholder bergaya stylized**, belum *stylized realistic*: tanpa tekstur, tanpa skeleton/skinning, tanpa simulasi kain.
Dunia game (Phase 4) tetap direncanakan memakai Three.js; avatar glTF akan menggantikan `buildCharacter`
dengan mempertahankan ID item yang sama.

Bila sistem meminta "kurangi gerakan" (reduced motion), animasi idle dan transisi dimatikan dengan sengaja.

## Uji di Supabase asli (wajib sebelum Phase 3)
| # | Langkah | Hasil benar | ✓ |
|---|---|---|---|
| 1 | Login Google dengan akun A | Layar Pilih Karaktermu | |
| 2 | Pilih IKHWAN, ganti pakaian/warna/aksesori, putar kamera | Berubah seketika; karakter bergerak halus | |
| 3 | Confirm | Lobi dengan "Karakter tersimpan di database" | |
| 4 | Table Editor: `characters`, `character_customizations` | Satu baris untuk user A, isinya sesuai | |
| 5 | Refresh | Karakter sama | |
| 6 | Logout, login lagi | Karakter sama | |
| 7 | Login A di perangkat lain (perlu alamat HTTPS hasil deploy, daftarkan di Google dan Redirect URLs) | Karakter sama | |
| 8 | Login akun B, buat AKHWAT | Baris kedua; baris A tidak berubah | |
| 9 | Dua tab: buka Lemari di tab 1 (A); di tab 2 logout lalu login B | Tab 1 pindah ke akun B, draf A hilang | |
| 10 | Matikan jaringan lalu Confirm | Pesan gagal, draf tetap, bisa dicoba lagi | |

Alamat `http://192.168.x.x` dari HP tidak didukung oleh setup login ini; gunakan HTTPS.

## Tes otomatis
```bash
npm test            # unit: auth, katalog = seed SQL, semua kombinasi outfit, aturan pakaian tertutup
npm run test:db     # RLS & fungsi (perlu PostgreSQL; Linux/macOS/WSL)
npm run test:e2e    # alur penuh di browser (opsional; juga perlu playwright + Chromium)
```
`test:e2e` memakai kode game asli dan PostgreSQL lokal, tetapi `supabase-js` serta login Google **ditiru**.
Perpindahan akun antar tab pada SDK asli hanya bisa dipastikan lewat langkah 9. Rendering tanpa GPU membuatnya lambat (beberapa menit).
