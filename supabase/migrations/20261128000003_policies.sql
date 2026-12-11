-- HIFZH WORLD 003: hak akses (GRANT) + Row Level Security.
-- Client (authenticated) hampir seluruhnya READ-ONLY. Tulis lewat RPC yang tervalidasi.

grant usage on schema public to anon, authenticated, service_role;

-- Data pribadi: hanya baris milik sendiri.
grant select on public.profiles, public.user_roles, public.characters,
  public.character_customizations, public.player_inventory, public.player_statistics,
  public.player_quests, public.hifzh_points, public.parkour_records, public.sanctions
  to authenticated;

create policy own_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_select on public.user_roles for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.characters for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.character_customizations for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.player_inventory for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.player_statistics for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.player_quests for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.hifzh_points for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.parkour_records for select to authenticated using (user_id = (select auth.uid()));
create policy own_select on public.sanctions for select to authenticated using (user_id = (select auth.uid()));

-- Riwayat match: hanya pesertanya.
grant select on public.matches, public.match_participants to authenticated;
create policy participant_select on public.matches for select to authenticated
  using (public.is_match_participant(id));
create policy participant_select on public.match_participants for select to authenticated
  using (public.is_match_participant(match_id));

-- Katalog: baca saja.
grant select on public.item_catalog, public.quest_catalog, public.parkour_courses to authenticated;
create policy catalog_select on public.item_catalog for select to authenticated using (true);
create policy catalog_select on public.quest_catalog for select to authenticated using (true);
create policy catalog_select on public.parkour_courses for select to authenticated using (true);

-- Block: dikelola pemiliknya.
grant select, insert, delete on public.user_blocks to authenticated;
create policy own_select on public.user_blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy own_insert on public.user_blocks for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy own_delete on public.user_blocks for delete to authenticated using (blocker_id = (select auth.uid()));

-- Report: boleh mengirim; kolom status/created_at tidak bisa diisi client.
grant insert (reporter_id, reported_id, reason, details) on public.player_reports to authenticated;
grant select on public.player_reports to authenticated;
create policy own_insert on public.player_reports for insert to authenticated with check (reporter_id = (select auth.uid()));
create policy own_select on public.player_reports for select to authenticated using (reporter_id = (select auth.uid()));

-- Server game (secret key, hanya di backend). Diberikan eksplisit karena project baru
-- Supabase tidak lagi memberi grant otomatis.
grant select, insert, update, delete on
  public.profiles, public.user_roles, public.characters, public.item_catalog,
  public.character_customizations, public.player_inventory, public.player_statistics,
  public.quest_catalog, public.player_quests, public.matches, public.match_participants,
  public.parkour_courses, public.parkour_records, public.user_blocks,
  public.player_reports, public.sanctions
  to service_role;
-- Buku besar poin bersifat append-only, bahkan untuk server.
revoke all on public.hifzh_points from service_role;
grant select, insert on public.hifzh_points to service_role;
-- Schema private sengaja tidak diberi grant ke service_role. Phase 6 akan menambah RPC
-- khusus server untuk memilih soal dan menutup pertandingan secara atomik.
