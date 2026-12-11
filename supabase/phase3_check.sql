-- Phase 3 (cinematic) TIDAK memerlukan migration baru. Skrip ini hanya MEMBACA.
-- Semua baris harus "lulus = true". Bila ada error "does not exist", lihat docs/PHASE3.md.
select * from (values
  ('kolom characters.cinematic_seen_at ada',
     exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'characters' and column_name = 'cinematic_seen_at')),
  ('fungsi mark_cinematic_seen ada',
     to_regprocedure('public.mark_cinematic_seen()') is not null),
  ('pemain boleh memanggilnya',
     has_function_privilege('authenticated', to_regprocedure('public.mark_cinematic_seen()'), 'execute')),
  ('tamu tidak boleh memanggilnya',
     not has_function_privilege('anon', to_regprocedure('public.mark_cinematic_seen()'), 'execute')),
  ('pemain tidak bisa menulis tabel characters langsung',
     not has_table_privilege('authenticated', 'public.characters', 'insert,update,delete'))
) as pemeriksaan(nama, lulus);
