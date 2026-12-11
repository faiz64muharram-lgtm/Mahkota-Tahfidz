-- Phase 5 (multiplayer) TIDAK memerlukan migration baru. Skrip ini hanya MEMBACA.
-- Semua baris harus "lulus = true". Bila ada error atau false, lihat docs/PHASE5.md.
select * from (values
  ('tabel user_blocks ada', to_regclass('public.user_blocks') is not null),
  ('tabel player_reports ada', to_regclass('public.player_reports') is not null),
  ('tabel sanctions ada', to_regclass('public.sanctions') is not null),
  ('RLS aktif di ketiganya', (select count(*) = 3 from pg_class
      where oid in (to_regclass('public.user_blocks'), to_regclass('public.player_reports'), to_regclass('public.sanctions')) and relrowsecurity)),
  ('pemain boleh membaca profil, karakter, blokir, dan sanksi (dibatasi RLS)',
      has_table_privilege('authenticated', 'public.profiles', 'select')
      and has_table_privilege('authenticated', 'public.characters', 'select')
      and has_table_privilege('authenticated', 'public.character_customizations', 'select')
      and has_table_privilege('authenticated', 'public.user_blocks', 'select')
      and has_table_privilege('authenticated', 'public.sanctions', 'select')),
  ('pemain boleh memblokir dan membuka blokir',
      has_table_privilege('authenticated', 'public.user_blocks', 'insert') and has_table_privilege('authenticated', 'public.user_blocks', 'delete')),
  ('pemain boleh melapor tetapi tidak mengisi status', 
      has_column_privilege('authenticated', 'public.player_reports', 'reason', 'insert')
      and not has_column_privilege('authenticated', 'public.player_reports', 'status', 'insert')
      and not has_table_privilege('authenticated', 'public.player_reports', 'update,delete')),
  ('pemain tidak bisa memberi atau menghapus sanksi', not has_table_privilege('authenticated', 'public.sanctions', 'insert,update,delete')),
  ('tamu tidak punya akses', not has_table_privilege('anon', 'public.user_blocks', 'select,insert')
      and not has_table_privilege('anon', 'public.player_reports', 'select,insert'))
) as pemeriksaan(nama, lulus);
