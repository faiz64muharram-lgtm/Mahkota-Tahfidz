-- Phase 6: jalankan SETELAH migration 005. Hanya membaca. Semua baris harus "lulus = true".
-- (Baris "bank soal" baru true setelah question_bank.sql dijalankan.)
with server_only(f) as (values
  ('public.arena_question_count()'), ('public.arena_pick_questions(uuid[])'),
  ('public.arena_start_match(uuid, smallint, jsonb, uuid[])'), ('public.arena_finish_match(uuid, uuid, boolean, jsonb)'),
  ('public.arena_cancel_match(uuid)'), ('public.arena_cancel_open_matches()'))
select * from (values
  ('fungsi arena ada', (select bool_and(to_regprocedure(f) is not null) from server_only)),
  ('hanya server yang bisa memanggil fungsi arena', (select bool_and(
      has_function_privilege('service_role', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
      and not has_function_privilege('anon', f, 'execute')) from server_only)),
  ('pemain bisa membaca papan peringkat, poin, dan riwayatnya',
      has_function_privilege('authenticated', 'public.get_hifzh_leaderboard(integer)', 'execute')
      and has_function_privilege('authenticated', 'public.get_my_hifzh_points()', 'execute')
      and has_function_privilege('authenticated', 'public.get_my_match_history(integer)', 'execute')),
  ('pemain tidak bisa menambah poin atau mengubah hasil', not has_table_privilege('authenticated', 'public.hifzh_points', 'insert,update,delete')
      and not has_table_privilege('authenticated', 'public.matches', 'insert,update,delete')
      and not has_table_privilege('authenticated', 'public.match_participants', 'insert,update,delete')),
  ('pemain tidak bisa menyentuh bank soal', not has_schema_privilege('authenticated', 'private', 'usage')),
  ('bank soal terisi: minimal 10 soal untuk tiap juz',
      (select count(*) = 3 from public.arena_question_count() where total >= 10))
) as pemeriksaan(nama, lulus);
