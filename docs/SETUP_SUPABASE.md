# Menghubungkan MAHKOTA TAHFIDZ ke Supabase

Nama menu dashboard Supabase dan Google bisa berubah. Rujukan resmi ada di bagian bawah.

## 1. Package yang di-install
Perlu **Node.js 22.12 atau lebih baru** (supabase-js sudah tidak mendukung Node 20).

```bash
cd hifzh-world
npm install          # supabase-js, three, vite, typescript, tsx, tipe-tipenya
npm run typecheck    # jalankan ini PERTAMA kali; lihat "Status pengujian" di README
npm test
npm run build
```
Simpan `package-lock.json` yang terbentuk ke Git agar versinya terkunci.

## 2. Membuat project Supabase
1. Buka https://supabase.com/dashboard, lalu **New project**.
2. Isi nama, password database (simpan di password manager), dan region terdekat dengan pemain (mis. Singapore).
3. Bila ada opsi **Automatically expose new tables**, biarkan tidak dicentang. Migration sudah memberi GRANT secara eksplisit.
4. Pastikan Data API aktif untuk schema `public`. **Jangan pernah** menambahkan schema `private` ke daftar exposed schemas.

## 3. Mengambil Project URL
Klik **Connect** di bagian atas project (atau buka pengaturan API). Bentuknya `https://abcdefgh.supabase.co`, tanpa `/rest/v1`.

## 4. Mengambil Publishable Key
**Settings → API Keys → tab Publishable and secret API keys.** Salin key berawalan `sb_publishable_`.
Bila hanya ada tombol *Create new API keys*, klik tombol itu.

> Key `sb_secret_...` dan `service_role` **tidak boleh** masuk frontend. Aplikasi dan konfigurasi Vite akan menolaknya.
> Jika pernah terlanjur ter-publish, rotate key tersebut. Key lama `anon`/`service_role` dijadwalkan deprecated awal 2027.
> Bila project Anda sudah memakai key `anon` lama, game tetap menerimanya (juga lewat nama `VITE_SUPABASE_ANON_KEY`).
> Sebaiknya pindah ke publishable key sebelum 2027. `service_role` tetap ditolak.

## 5 & 6. Google Cloud Console dan Google OAuth
Di Supabase, buka **Authentication → Sign In / Providers → Google** dan salin **Callback URL**
(`https://<project-ref>.supabase.co/auth/v1/callback`). Biarkan halaman ini terbuka.

Di https://console.cloud.google.com:
1. Buat atau pilih project, lalu buka **Google Auth Platform**.
2. **Branding:** nama aplikasi "MAHKOTA TAHFIDZ" dan email dukungan.
3. **Audience:** pilih External. Selama status *Testing*, tambahkan Gmail Anda dan akun kedua sebagai **Test users**.
4. **Data Access:** pastikan scope `openid`, `userinfo.email`, dan `userinfo.profile`.
5. **Clients → Create client → Web application.**
   - Authorized JavaScript origins: `http://localhost:5173` (nanti tambah domain produksi, mis. `https://domainanda.com`).
   - Authorized redirect URIs: tempel **Callback URL dari Supabase** (bukan alamat localhost game).
6. Salin **Client ID** dan **Client Secret**.

Kembali ke Supabase: aktifkan provider Google, tempel Client ID dan Client Secret, lalu **Save**.
Client Secret hanya disimpan di dashboard Supabase, tidak di file proyek.

Di halaman providers yang sama, **matikan provider Email** (dan pastikan Anonymous sign-ins mati).
Database juga menolak akun tanpa identitas Google.

## 7. Redirect URL
**Authentication → URL Configuration:**
- Site URL: `http://localhost:5173` (ganti ke domain produksi saat rilis).
- Redirect URLs: `http://localhost:5173/**`. Untuk produksi, daftarkan alamat persis, mis. `https://domainanda.com/`.

Buka game lewat `localhost`, bukan `127.0.0.1`.

## 8. SQL yang dijalankan
Di **SQL Editor**, jalankan isi file berikut **satu per satu, berurutan**, pada project yang masih baru:

1. `supabase/migrations/20261128000001_schema.sql`
2. `supabase/migrations/20261128000002_functions.sql`
3. `supabase/migrations/20261128000003_policies.sql`
4. `supabase/migrations/20261128000004_seed_catalog.sql`

File 1–3 hanya dijalankan sekali; file 4 aman diulang. Lalu jalankan `supabase/verify.sql` per query:
semua `rls_aktif` bernilai true, `jumlah_item` = 16, dan ketiga kolom `client_bisa_...` bernilai false.

Alternatif dengan Supabase CLI: `npx supabase init`, `npx supabase login`,
`npx supabase link --project-ref <ref>`, lalu `npx supabase db push`.
Pilih salah satu cara saja; jika sudah memakai SQL Editor, jangan lanjutkan dengan `db push`.

**Jangan** menjalankan apa pun dari `supabase/tests/` di project Supabase.

## 9. Mengisi .env
```bash
cp apps/client/.env.example apps/client/.env.local
```
```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxxxxx
```
`apps/server/.env.example` baru dipakai pada Phase 5. Restart `npm run dev` setelah mengubah env.

## 10. Menguji
Jalankan `npm run dev`, lalu buka http://localhost:5173.

| # | Langkah | Hasil yang benar |
|---|---|---|
| 1 | Klik Login with Google | Pindah ke Google, lalu kembali ke layar Pilih Karaktermu (akun yang sudah punya karakter langsung ke lobi, atau ke cinematic bila belum pernah menontonnya) |
| 2 | Table Editor: `profiles`, `user_roles`, `player_statistics` | Satu baris baru; `google_uid` terisi; role `player` |
| 3 | Setelah membuat karakter, simpan username di lobi | Tersimpan; `Admin_1` ditolak |
| 4 | Refresh, lalu tutup dan buka browser | Tetap login (kecuali mode privat atau data situs dihapus) |
| 5 | Login di perangkat/browser lain setelah deploy, atau browser lain di komputer yang sama | Username sama |
| 6 | Logout, lalu refresh | Tetap logout |
| 7 | Batalkan di layar Google | Kembali ke login dengan pesan |
| 8 | Login akun Google kedua | Profil terpisah |

Uji bahwa orang tanpa login ditolak:
```bash
curl "https://<ref>.supabase.co/rest/v1/profiles?select=*" -H "apikey: <publishable key>"
```
Hasil yang benar: error `permission denied`, bukan data.

### Menjadikan diri Anda super admin (sekali, lewat SQL Editor)
Login dulu di game, lalu:
```sql
update public.user_roles set role = 'super_admin'
 where user_id = (select id from public.profiles where email = 'emailanda@gmail.com');
```

## Masalah umum
| Gejala | Penyebab |
|---|---|
| `redirect_uri_mismatch` | Redirect URI di Google tidak sama persis dengan Callback URL Supabase |
| `provider is not enabled` | Google belum diaktifkan atau belum di-Save |
| Akses diblokir Google | Akun belum masuk Test users |
| Kembali ke alamat yang salah | `http://localhost:5173/**` belum ada di Redirect URLs |
| "Database belum lengkap" / "Akses database ditolak" | Migration belum lengkap |
| "Hanya akun Google yang bisa bermain" | Login memakai provider selain Google |

## Rujukan
- [Sign in with Google](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
- [Publishable dan secret keys](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)
- [Perubahan grant Data API](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
- [Node 20 tidak lagi didukung](https://supabase.com/changelog/45715-deprecation-notice-dropping-support-for-node-js-20)
