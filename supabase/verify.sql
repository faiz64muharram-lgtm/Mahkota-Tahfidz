-- Jalankan di SQL Editor setelah keempat migration (hanya membaca).
select n.nspname as schema, c.relname as tabel, c.relrowsecurity as rls_aktif
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname in ('public','private') and c.relkind = 'r' order by 1, 2;
select count(*) as jumlah_item from public.item_catalog;  -- harus 16
select has_table_privilege('authenticated','public.hifzh_points','insert') as client_bisa_tambah_poin,     -- false
       has_table_privilege('authenticated','public.user_roles','update')   as client_bisa_ubah_role,       -- false
       has_schema_privilege('authenticated','private','usage')             as client_bisa_akses_bank_soal; -- false
