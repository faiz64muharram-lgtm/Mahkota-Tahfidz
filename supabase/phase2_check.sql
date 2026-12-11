-- Phase 2 TIDAK memerlukan migration baru. Skrip ini hanya MEMBACA, untuk memastikan
-- database yang sudah tersambung memiliki semua yang dibutuhkan. Semua baris harus "lulus = true".
with expected_items(id) as (values
  ('koko_putih'),('koko_hitam'),('koko_modern'),('kemeja_muslim'),('celana_panjang'),('sarung'),('peci'),('songkok'),
  ('sandal'),('gamis'),('gamis_modern'),('abaya'),('khimar'),('hijab_panjang'),('jilbab_syari'),('tas_santri'))
select * from (values
  ('tabel characters & character_customizations ada',
     to_regclass('public.characters') is not null and to_regclass('public.character_customizations') is not null),
  ('fungsi save_character ada',
     to_regprocedure('public.save_character(public.character_gender,jsonb,jsonb)') is not null),
  ('16 item katalog lengkap',
     not exists (select 1 from expected_items e where not exists (select 1 from public.item_catalog c where c.id = e.id))),
  ('RLS aktif pada kedua tabel karakter',
     (select bool_and(relrowsecurity) from pg_class where oid in ('public.characters'::regclass, 'public.character_customizations'::regclass))),
  ('pemain boleh membaca (dibatasi RLS)',
     has_table_privilege('authenticated','public.characters','select') and has_table_privilege('authenticated','public.character_customizations','select')),
  ('pemain tidak bisa menulis langsung',
     not has_table_privilege('authenticated','public.characters','insert,update,delete')
     and not has_table_privilege('authenticated','public.character_customizations','insert,update,delete')),
  ('pemain boleh memanggil save_character, tamu tidak',
     has_function_privilege('authenticated','public.save_character(public.character_gender,jsonb,jsonb)','execute')
     and not has_function_privilege('anon','public.save_character(public.character_gender,jsonb,jsonb)','execute'))
) as pemeriksaan(nama, lulus);
