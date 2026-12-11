-- MAHKOTA TAHFIDZ 007: quest harian + XP. HANYA MENAMBAH: memakai quest_catalog, player_quests, player_statistics
-- yang sudah ada sejak migration 001. Aman dijalankan ulang.
-- XP TERPISAH dari Hifzh Points: fungsi di sini tidak pernah menyentuh hifzh_points.
-- Kemajuan quest hanya ditulis oleh server game (service_role); pemain hanya membaca miliknya sendiri.

insert into public.quest_catalog (id, title, description, is_daily, target, xp_reward) values
  ('daily_checkpoint', 'Pendaki Pemula', 'Capai 3 checkpoint di Parkour Utama.', true, 3, 20),
  ('daily_parkour', 'Sampai di Puncak', 'Selesaikan Parkour Utama sampai finish.', true, 1, 50),
  ('daily_arena_play', 'Berani Bertanding', 'Ikuti 1 pertandingan hafalan di arena.', true, 1, 30),
  ('daily_arena_win', 'Juara Hari Ini', 'Menangkan 1 pertandingan hafalan.', true, 1, 40)
on conflict (id) do nothing;

-- Peristiwa dari server → quest. Level naik tiap 100 XP.
create or replace function public.quest_event(p_user uuid, p_event text, p_amount integer default 1)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_quest text; v_target integer; v_xp integer; v_day date := (now() at time zone 'UTC')::date;
  v_progress integer; v_done boolean := false; v_gained integer := 0; v_was_done boolean;
begin
  v_quest := case p_event
    when 'parkour_checkpoint' then 'daily_checkpoint' when 'parkour_finish' then 'daily_parkour'
    when 'arena_played' then 'daily_arena_play' when 'arena_won' then 'daily_arena_win' end;
  if v_quest is null or p_amount < 1 or p_amount > 10 then return jsonb_build_object('completed', false, 'xp', 0); end if;
  select target, xp_reward into v_target, v_xp from public.quest_catalog where id = v_quest and is_daily;
  if v_target is null then return jsonb_build_object('completed', false, 'xp', 0); end if;

  insert into public.player_quests (user_id, quest_id, period_start) values (p_user, v_quest, v_day) on conflict do nothing;
  select progress, completed_at is not null into v_progress, v_was_done
    from public.player_quests where user_id = p_user and quest_id = v_quest and period_start = v_day for update;
  if v_was_done then return jsonb_build_object('completed', false, 'xp', 0); end if;
  v_progress := least(v_target, v_progress + p_amount);
  if v_progress >= v_target then
    v_done := true; v_gained := v_xp;
    update public.player_quests set progress = v_progress, completed_at = now(), claimed_at = now()
     where user_id = p_user and quest_id = v_quest and period_start = v_day;
    insert into public.player_statistics (user_id, xp, level) values (p_user, v_xp, 1 + v_xp / 100)
    on conflict (user_id) do update set xp = public.player_statistics.xp + v_xp,
      level = 1 + (public.player_statistics.xp + v_xp) / 100, updated_at = now();
  else
    update public.player_quests set progress = v_progress where user_id = p_user and quest_id = v_quest and period_start = v_day;
  end if;
  return jsonb_build_object('completed', v_done, 'xp', v_gained);
end $$;

-- Quest harian hari ini (UTC) milik pemain yang login, termasuk yang belum dimulai.
create or replace function public.get_my_quests()
returns table (id text, title text, description text, target integer, progress integer, xp_reward integer, completed boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.title, c.description, c.target, coalesce(q.progress, 0), c.xp_reward, q.completed_at is not null
    from public.quest_catalog c
    left join public.player_quests q on q.quest_id = c.id and q.user_id = (select auth.uid()) and q.period_start = (now() at time zone 'UTC')::date
   where c.is_daily order by c.xp_reward, c.id;
$$;

revoke execute on function public.quest_event(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.quest_event(uuid, text, integer) to service_role;
revoke execute on function public.get_my_quests() from public, anon, authenticated;
grant execute on function public.get_my_quests() to authenticated;
