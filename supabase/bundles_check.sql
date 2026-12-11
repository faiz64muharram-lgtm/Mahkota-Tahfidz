-- Bundle & pet (migration 008): jalankan SETELAH migration 008. Hanya membaca. Semua baris harus "lulus = true".
select * from (values
  ('15 item bundle ada dan terkunci', (select count(*) = 15 and bool_and(not is_free) from public.item_catalog where id ~ '_b(100|200|300)$')),
  ('empat pet ada, masing-masing punya misi hadiah', (select count(*) = 4 and bool_and(reward_quest is not null) from public.pets)),
  ('pemain tidak bisa memberi diri sendiri item/pet', not has_table_privilege('authenticated', 'public.player_inventory', 'insert,update,delete')
      and not has_table_privilege('authenticated', 'public.player_pets', 'insert,update,delete')),
  ('pemain bisa membuka bundle, melihat dan memilih pet', has_function_privilege('authenticated', 'public.claim_point_bundles()', 'execute')
      and has_function_privilege('authenticated', 'public.get_my_pets()', 'execute')
      and has_function_privilege('authenticated', 'public.set_active_pet(text)', 'execute')
      and not has_function_privilege('anon', 'public.claim_point_bundles()', 'execute')),
  ('quest_event tetap hanya untuk server', not has_function_privilege('authenticated', 'public.quest_event(uuid, text, integer)', 'execute')
      and has_function_privilege('service_role', 'public.quest_event(uuid, text, integer)', 'execute'))
) as pemeriksaan(nama, lulus);
