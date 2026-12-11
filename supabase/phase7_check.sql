-- Phase 7: jalankan SETELAH migration 006. Hanya membaca. Semua baris harus "lulus = true".
select * from (values
  ('kursus utama ada', exists (select 1 from public.parkour_courses where id = 'utama')),
  ('pemain tidak bisa menulis rekor', not has_table_privilege('authenticated', 'public.parkour_records', 'insert,update,delete')
      and not has_table_privilege('anon', 'public.parkour_records', 'select,insert,update,delete')),
  ('hanya server yang bisa menulis rekor', has_function_privilege('service_role', 'public.parkour_record(uuid, text, integer)', 'execute')
      and not has_function_privilege('authenticated', 'public.parkour_record(uuid, text, integer)', 'execute')
      and not has_function_privilege('anon', 'public.parkour_record(uuid, text, integer)', 'execute')),
  ('pemain bisa membaca papan rekor', has_function_privilege('authenticated', 'public.get_parkour_leaderboard(text, integer)', 'execute')
      and not has_function_privilege('anon', 'public.get_parkour_leaderboard(text, integer)', 'execute'))
) as pemeriksaan(nama, lulus);
