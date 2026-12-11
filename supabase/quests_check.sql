-- Quest (migration 007): jalankan SETELAH migration 007. Hanya membaca. Semua baris harus "lulus = true".
select * from (values
  ('quest harian ada (4 inti, + bonus bila migration 011)', (select count(*) >= 4 from public.quest_catalog where is_daily and id like 'daily\_%')),
  ('hanya server yang bisa memajukan quest', has_function_privilege('service_role', 'public.quest_event(uuid, text, integer)', 'execute')
      and not has_function_privilege('authenticated', 'public.quest_event(uuid, text, integer)', 'execute')
      and not has_function_privilege('anon', 'public.quest_event(uuid, text, integer)', 'execute')),
  ('pemain bisa membaca quest sendiri', has_function_privilege('authenticated', 'public.get_my_quests()', 'execute')
      and not has_function_privilege('anon', 'public.get_my_quests()', 'execute')),
  ('pemain tidak bisa menulis quest atau XP', not has_table_privilege('authenticated', 'public.player_quests', 'insert,update,delete')
      and not has_table_privilege('authenticated', 'public.player_statistics', 'update'))
) as pemeriksaan(nama, lulus);
