# Arsitektur MAHKOTA TAHFIDZ

## Pilihan teknologi
| Lapisan | Pilihan | Alasan |
|---|---|---|
| Render 3D | Three.js (WebGL2) + TypeScript + Vite | Berjalan di browser PC/HP, ringan diunduh, kontrol penuh atas optimasi |
| Multiplayer | Node.js + WebSocket (`ws`), `apps/server` | Server-authoritative; satu bahasa dan satu kode simulasi dengan client |
| Auth dan data | Supabase (Postgres, Auth, RLS) | Sesuai permintaan |
| Asset | Blender → glTF/GLB, tekstur KTX2, kompresi Meshopt | Format standar web |

**Perubahan di Phase 5:** rencana awal memakai Colyseus. Paketnya tidak bisa di-install dan diuji di lingkungan
pengembangan, jadi server ditulis di atas `ws` dengan protokol kecil sendiri (`apps/client/src/net/protocol.ts`),
lengkap dengan ruang, prediksi, interpolasi, dan sambung ulang, serta diuji dengan dua client. Konsekuensinya:
matchmaking, banyak ruang, dan scale-out harus dibuat sendiri. Ditinjau lagi sebelum arena (Phase 6) bila perlu.

Dipertimbangkan: Unity dan Unreal punya editor dan tooling lebih matang, tetapi build web (terutama di HP) lebih berat,
dan Unreal 5 tidak punya target web resmi. Godot bisa diekspor ke web dengan renderer Compatibility.
Babylon.js juga layak. **Konsekuensi Three.js:** tidak ada editor level, animasi controller, atau fisika bawaan.
Dunia disusun di Blender; fisika/kolisi direncanakan memakai Rapier.

**Keadaan sekarang:** studio, cinematic, dan dunia tahap 1 memakai renderer WebGL2 kecil sendiri
(`src/studio/engine.ts`) agar bisa dijalankan dan diuji tanpa dependensi. Three.js hanya dipakai latar landing.
**Keputusan sebelum asset glTF masuk:** pindahkan renderer ke Three.js (loader glTF, skeleton, LOD, culling).
Peta, fisika, kamera, kontrol, dan timeline tidak bergantung pada renderer. Fisika saat ini buatan sendiri
(`world/physics.ts`, tabrakan kotak dan silinder); Rapier dipakai bila bentuk dunia sudah memerlukannya.

## Aturan desain wajib: karakter tanpa mata
Berlaku untuk semua karakter: pemain, pemain lain di multiplayer, ustadz, santri, penjaga kantin, orang tua di cinematic,
NPC Faiz Muharram, dan model preview.
- Dilarang: bola mata, iris, pupil, kelopak, bulu mata, tekstur mata, mata kartun maupun realistis, dan alis yang
  menggambarkan bentuk mata. Dilarang juga menggantinya dengan kacamata, visor, atau penutup wajah.
- Area mata berupa permukaan kulit yang halus. Hidung dan mulut boleh ada.
- Semua karakter saat ini dibuat lewat `buildCharacter`. `tests/character.test.ts` menolak bagian bernama mata/alis
  dan bagian lain apa pun yang menutupi zona mata.
- **Asset eksternal (glTF/GLB):** tes di atas **tidak** memeriksa file model atau tekstur. Setiap avatar impor wajib
  dibersihkan di Blender (geometri, tekstur albedo/normal, morph target, tulang mata), diperiksa dari dekat di dalam game,
  dan dicatat di `docs/ASSET_LICENSES.md` sebelum dipakai. Model yang tidak bisa dibersihkan tidak dipakai.

## Topologi
```
Browser (Three.js) ──HTTPS──► Supabase Auth + Data API (baca data sendiri, RPC tervalidasi)
        │
        └──WebSocket──► Server game ──publishable key + token pemain (RLS berlaku)──► Supabase
                         └─ satu ruang dunia: posisi, animasi, duduk, emote, chat
```
- Server memverifikasi token Supabase saat client bergabung. ID pemain tidak pernah dipercaya dari isi pesan.
- Fitur multiplayer biasa **tidak memakai secret key**. Arena (Phase 6) menulis hasil match dan poin lewat fungsi
  `arena_*` yang hanya bisa dipanggil `service_role`; key-nya (`SUPABASE_SECRET_KEY`) **hanya di environment server**
  / `apps/server/.env`, tidak pernah dibaca dari berkas client. Tanpa key, arena nonaktif dan sisanya tetap jalan.
- Satu ruang, batas 50 pemain. Angka ini **asumsi** yang belum diuji beban. Belum ada interest management:
  keadaan semua pemain dikirim ke semua pemain; client hanya menggambar yang dekat.
- Gerak: client memprediksi, server mensimulasi, pemain lain diinterpolasi.
- Server butuh proses Node yang berjalan terus. Hosting statis/serverless tidak cukup.
- Rencana Phase 6: 10 arena dalam server yang sama. Index `one_active_match_per_arena` mengasumsikan **satu**
  server dan perlu kolom shard sebelum scale-out.

## Keamanan data
- Client hanya membaca datanya sendiri. Karakter dan username ditulis lewat RPC yang memvalidasi.
- Poin, hasil match, statistik, inventory, quest, rekor parkour, dan role tidak bisa ditulis client.
- Bank soal dan riwayat soal berada di schema `private`, di luar Data API.
- `hifzh_points`: `match_id` unik, nilai tetap 30, append-only bagi server.
- Database **belum** memastikan penerima poin adalah pemenang. Phase 6 menambah RPC khusus server yang
  menutup match, mengunci baris, dan menulis hasil + poin + statistik dalam satu transaksi idempoten.
- NPC "ADMIN — FAIZ MUHARRAM" hanya karakter. Hak admin hanya dari `user_roles`.
- Menghapus akun ikut menghapus data peserta dan poinnya. Kebijakan retensi riwayat lawan diputuskan sebelum rilis.

## Rancangan Tahfidz (Phase 6; implementasi dan aturan: docs/PHASE6.md)
- Sumber teks: [Tanzil Project](https://tanzil.net/docs/text_license), CC BY 3.0: teks disalin apa adanya
  (tidak boleh diubah), sumber dan tautan tanzil.net dicantumkan, notice hak cipta disertakan.
  Baca ketentuan lengkapnya sebelum rilis.
- Soal dibuat dengan skrip impor dari file resmi + checksum. Tidak ada ayat yang diketik manual atau dibuat AI.
- Normalisasi harakat/tanda hanya pada salinan di memori untuk membandingkan jawaban. Teks tampilan tidak diubah.
  Aturan normalisasi (hamzah, alif, rasm Uthmani vs imla'i) wajib diuji dan ditinjau oleh pengajar Al-Qur'an.
- Jawaban dinilai di server; client tidak menerima kunci sebelum ronde ditutup.
- Acak tanpa pengembalian, mengecualikan soal terbaru milik **kedua** pemain.

### Keputusan yang perlu diambil sebelum Phase 6
1. **Mengetik Arab di HP** lambat. Lomba kecepatan bisa lebih mengukur kemampuan mengetik daripada hafalan.
   Opsi: ketik beberapa kata pertama saja, atau mode susun kata untuk pertandingan.
2. **Kecurangan di luar game** (mushaf atau perangkat lain) tidak bisa dicegah secara teknis. Batas waktu per soal
   dan larangan tempel hanya mengurangi.

## Roadmap
| Phase | Isi | Status |
|---|---|---|
| 1 | Arsitektur, setup, skema + RLS, scaffold Supabase, Google Auth, landing | Kode ditulis; lihat status pengujian di README |
| 2 | Pilih karakter, avatar modular, preview 360°, simpan via `save_character` | Kode selesai; perlu uji di Supabase asli (docs/PHASE2.md). Avatar masih procedural |
| 3 | Cinematic, mobil, orang tua, skip/putar ulang | Kode selesai; perlu uji di Supabase asli (docs/PHASE3.md). Model masih placeholder |
| 4 | Dunia: terrain, masjid, 3 asrama, kantin, lapangan, kolam, taman, 5 parkour, 10 arena | **Tahap 1 selesai**: jalan/lari/lompat PC+HP, masjid, 4 asrama, kantin, lapangan, kolam, taman. Belum: interior, medan berbukit, parkour, arena |
| 5 | Server game, sinkronisasi, emote, duduk, chat + filter/mute/block/report; uji 2 client | Kode selesai; diuji dengan Supabase tiruan. Perlu uji di Supabase asli (docs/PHASE5.md) |
| 6 | Bank soal, arena 1v1, skor, history, leaderboard; uji manipulasi | Kode selesai; diuji dengan PostgreSQL lokal + dua browser. Importer belum diuji dengan berkas Tanzil asli; perlu uji di Supabase asli (docs/PHASE6.md) |
| 7 | Audio, murottal, SFX, mini game, NPC Faiz Muharram, quest | Sebagian: Papan Juara, menu musik 3 album, SFX (7a, 7b). Parkour utama + NPC Faiz (7c-1/2) selesai; quest harian + XP (7c-3) selesai; pencapaian, mini game, 4 course lain belum |
| 8 | Kontrol mobile, optimasi (LOD, instancing, culling, streaming), keamanan, uji beban | Belum |
| tambahan | Mading, bundle poin, pet, 15 arena per level juz, main sendiri, nama bebas, bangunan berisi, kolam + perosotan | Kode selesai; perlu uji di Supabase asli (docs/PHASE9.md, docs/PHASE10.md) |
| Tambahan | Mading 10 foto, bundle 100/200/300 poin, 4 pet hadiah misi (docs/PHASE9.md) | Selesai (kode); perlu migration 008 dan diuji di Supabase asli |

Kontrol sentuh dan anggaran performa dipikirkan sejak Phase 2, tidak ditunda sampai Phase 8.

## Kebutuhan asset (belum ada satu pun asset eksternal di proyek)
Logo SVG dan latar landing procedural dibuat sendiri. Latar itu placeholder, bukan kualitas visual final.
Kualitas *stylized realistic* **tidak dapat dicapai hanya dengan geometri procedural**.

| Prioritas | Asset | Catatan |
|---|---|---|
| Tinggi | 2 avatar dasar ber-rig (ikhwan, akhwat) satu skeleton | Pakaian modular harus mengikuti skeleton yang sama |
| Tinggi | 16 item pakaian sesuai katalog | Pakaian akhwat tertutup dan diuji saat lari/duduk agar tidak tembus; kemungkinan besar perlu dibuat khusus |
| Tinggi | Animasi: idle, jalan, lari, lompat, duduk, ±14 emote | Periksa lisensi untuk distribusi di game web |
| Tinggi | Modul arsitektur: masjid, asrama, interior, arena | Modular agar bisa di-instance |
| Sedang | Vegetasi + LOD, tekstur PBR, HDRI, mobil, NPC | |
| Sedang | SFX berlisensi jelas | |
| Anda | Berkas musik album (Al-Muqit, Bukhatir, Maher Zain) di `apps/client/public/assets/audio/music/<album>/` + `playlist.json` (Phase 7, lihat docs/PHASE7.md) | Pastikan Anda punya izin distribusi |

Setiap asset eksternal dicatat (sumber, pembuat, lisensi) di `docs/ASSET_LICENSES.md` saat ditambahkan.
