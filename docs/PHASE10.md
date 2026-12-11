# Tambahan: 15 arena per level juz, main sendiri, nama bebas, bangunan berisi, kolam + perosotan

## Migration baru (jalankan SETELAH 008): `20261206000009_arena_levels_solo.sql`
Hanya menambah/melonggarkan, tidak ada tabel atau data yang dihapus; aman dijalankan ulang.
- Username: format baru `^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$` (3–20 karakter, spasi/titik/_/- boleh di tengah, tanpa dua spasi). Nama tetap unik tanpa beda kapital dan nama mirip admin/moderator/Faiz Muharram tetap dicadangkan. Hak admin TIDAK ditentukan nama.
- `matches.arena_number` boleh 1–15 (constraint diganti).
- `arena_pick_questions_level(p_users, p_level)` (hanya server/service_role): level 1 = juz 30, level 2 = juz 30+29, level 3 = juz 30+29+28; tiap juz di level itu muncul minimal sekali. Fungsi lama `arena_pick_questions` tidak dihapus.
- Main sendiri: tabel `private.solo_sessions` (RLS aktif, tak bisa dibaca pemain), `solo_start(p_juz smallint[])`, `solo_answer(p_session, p_n, p_choice)`. Jawaban benar disimpan di database dan baru dikirim SETELAH soal itu dijawab; jawaban wajib berurutan; sesi orang lain tertutup; maksimal 30 sesi per jam. Mode ini TIDAK memberi Hifzh Points.
Cek: `supabase/tests/run.sh` (lokal) — baris `[level+solo+username …] ok`.

## Arena 15
- Arena 1–5 (baris z=80, hijau) juz 30; 6–10 (z=97, biru) juz 30+29; 11–15 (z=114, ungu) juz 30+29+28. Nama tampil: "Arena 7 · Juz 30 + 29". Batas dunia diperluas sampai z=125.
- Server mengirim level arena ke database saat memilih soal; ID pertandingan/hasil tetap hanya dari server.

## Main sendiri
Lobi → **Main sendiri** → pilih juz (28/29/30, boleh lebih dari satu) → 5 soal pilihan A–D (40 detik/soal) → hasil. Pilihan juz sebelum soal muncul.

## Nama bebas
Nama tampilan wajib diisi dan disimpan di lobi sebelum **Masuk pesantren** (sebelumnya yang belum mengisi tampil sebagai "Santri-xxxx").

## Bangunan yang bisa dimasuki
- Masjid (pintu utama di tengah): saf & karpet salat, mimbar yang bisa dinaiki, mihrab, lemari mushaf, rehal, tiang, kandil, jam, rak sandal.
- 4 asrama (pintu di sisi menghadap tengah): ranjang susun, lemari, meja belajar + kursi, rak sepatu, dispenser, karpet lorong, papan tulis.
- Kantin (pintu di sisi timur gedung): dapur (kompor, kulkas, meja olah, rak piring); meja makan + bangku di bawah atap depan.
- Hanya lantai dasar yang bisa dimasuki; lantai atas asrama masih tampak dari luar saja (tanpa tangga). Kamera berhenti di bawah langit-langit saat di dalam.
- Data bangunan: `apps/client/src/world/buildings.ts` (satu sumber untuk tabrakan, kamera, dan gambar).

## Kolam renang + perosotan
- Kolam kini bak yang dalam (dasar −1,5 m, air −0,2 m): masuk lewat tangga di sisi selatan atau langsung melompat dari bibir; di air gerak ×0,55 dan badan tenggelam sebahu. (Belum ada animasi renang khusus; memakai animasi jalan.)
- Menara perosotan di sisi utara: naik tangga kayu dari barat, tekan **Meluncur di perosotan** di dekat pintu luncur. Lintasan dihitung server (sama dengan client), input diabaikan saat meluncur, mendarat di air.

## Belum teruji / jujur
- Semua diuji di Postgres lokal + tiruan REST, bukan Supabase asli; Google login asli belum dites.
- Tampilan bangunan/kolam dicek lewat screenshot WebGL perangkat lunak, bukan GPU/HP asli.
- Dua client dites untuk arena, pet, dan dunia; perosotan dites satu client (client lain melihatnya lewat state biasa).
