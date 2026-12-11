-- MAHKOTA TAHFIDZ 011: quest harian reset tengah malam WIB (Asia/Jakarta) + 2 misi bonus yang bergilir tiap hari.
-- HANYA MENAMBAH/MENGGANTI FUNGSI (create or replace) dan menambah baris katalog. Tidak ada DROP, tidak ada data dihapus.
-- XP tetap TERPISAH dari Hifzh Points; hanya server (service_role) yang memajukan quest.

insert into public.quest_catalog (id, title, description, is_daily, target, xp_reward) values
  ('daily_checkpoint9', 'Sembilan Pijakan', 'Capai 9 checkpoint di Parkour Utama (3 kali jalan).', true, 9, 40),
  ('daily_arena_play3', 'Tiga Pertandingan', 'Ikuti 3 pertandingan hafalan di arena.', true, 3, 60),
  ('daily_arena_win2', 'Dua Kemenangan', 'Menangkan 2 pertandingan hafalan.', true, 2, 70),
  ('daily_parkour_twice', 'Dua Kali Finish', 'Selesaikan Parkour Utama 2 kali.', true, 2, 60)
on conflict (id) do nothing;

-- Tanggal quest = tanggal di WIB, jadi pergantian hari tepat pukul 00.00 WIB.
create or replace function public.quest_today() returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Jakarta')::date $$;

-- 4 quest inti selalu aktif. 4 quest bonus bergilir: tiap hari 2 di antaranya aktif.
create or replace function public.quest_is_active(p_quest text, p_day date) returns boolean language sql immutable set search_path = ''
as $$
  select case
    when p_quest in ('daily_checkpoint', 'daily_parkour', 'daily_arena_play', 'daily_arena_win') then true
    else coalesce(((array_position(array['daily_checkpoint9','daily_arena_play3','daily_arena_win2','daily_parkour_twice'], p_quest) - 1
                    - (p_day - date '2026-01-01')) % 4 + 4) % 4 in (0, 1), false)
  end
$$;

-- Memajukan SATU quest. Internal: dipanggil quest_event saja.
create or replace function public.quest_progress_one(p_user uuid, p_quest text, p_amount integer, p_day date)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_target integer; v_xp integer; v_progress integer; v_done boolean := false; v_gained integer := 0; v_was_done boolean; v_pet text;
begin
  if not public.quest_is_active(p_quest, p_day) then return jsonb_build_object('completed', false, 'xp', 0); end if;
  select target, xp_reward into v_target, v_xp from public.quest_catalog where id = p_quest and is_daily;
  if v_target is null then return jsonb_build_object('completed', false, 'xp', 0); end if;

  insert into public.player_quests (user_id, quest_id, period_start) values (p_user, p_quest, p_day) on conflict do nothing;
  select progress, completed_at is not null into v_progress, v_was_done
    from public.player_quests where user_id = p_user and quest_id = p_quest and period_start = p_day for update;
  if v_was_done then return jsonb_build_object('completed', false, 'xp', 0); end if;
  v_progress := least(v_target, v_progress + p_amount);
  if v_progress >= v_target then
    v_done := true; v_gained := v_xp;
    update public.player_quests set progress = v_progress, completed_at = now(), claimed_at = now()
     where user_id = p_user and quest_id = p_quest and period_start = p_day;
    insert into public.player_statistics (user_id, xp, level) values (p_user, v_xp, 1 + v_xp / 100)
    on conflict (user_id) do update set xp = public.player_statistics.xp + v_xp,
      level = 1 + (public.player_statistics.xp + v_xp) / 100, updated_at = now();
    insert into public.player_pets (user_id, pet_id)
    select p_user, p.id from public.pets p where p.reward_quest = p_quest
    on conflict do nothing returning pet_id into v_pet;
  else
    update public.player_quests set progress = v_progress where user_id = p_user and quest_id = p_quest and period_start = p_day;
  end if;
  return jsonb_build_object('completed', v_done, 'xp', v_gained, 'pet', v_pet);
end $$;

create or replace function public.quest_event(p_user uuid, p_event text, p_amount integer default 1)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_quests text[]; v_q text; v_r jsonb; v_day date := public.quest_today();
  v_done boolean := false; v_xp integer := 0; v_pet text;
begin
  v_quests := case p_event
    when 'parkour_checkpoint' then array['daily_checkpoint', 'daily_checkpoint9']
    when 'parkour_finish' then array['daily_parkour', 'daily_parkour_twice']
    when 'arena_played' then array['daily_arena_play', 'daily_arena_play3']
    when 'arena_won' then array['daily_arena_win', 'daily_arena_win2'] end;
  if v_quests is null or p_amount < 1 or p_amount > 10 then return jsonb_build_object('completed', false, 'xp', 0); end if;
  foreach v_q in array v_quests loop
    v_r := public.quest_progress_one(p_user, v_q, p_amount, v_day);
    v_done := v_done or (v_r->>'completed')::boolean;
    v_xp := v_xp + (v_r->>'xp')::integer;
    v_pet := coalesce(v_pet, v_r->>'pet');
  end loop;
  return jsonb_build_object('completed', v_done, 'xp', v_xp, 'pet', v_pet);
end $$;

create or replace function public.get_my_quests()
returns table (id text, title text, description text, target integer, progress integer, xp_reward integer, completed boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.title, c.description, c.target, coalesce(q.progress, 0), c.xp_reward, q.completed_at is not null
    from public.quest_catalog c
    left join public.player_quests q on q.quest_id = c.id and q.user_id = (select auth.uid()) and q.period_start = public.quest_today()
   where c.is_daily and public.quest_is_active(c.id, public.quest_today()) order by c.xp_reward, c.id;
$$;

revoke execute on function public.quest_progress_one(uuid, text, integer, date) from public, anon, authenticated;
revoke execute on function public.quest_event(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.quest_event(uuid, text, integer) to service_role;
revoke execute on function public.get_my_quests() from public, anon, authenticated;
grant execute on function public.get_my_quests() to authenticated;
revoke execute on function public.quest_today() from public, anon;
revoke execute on function public.quest_is_active(text, date) from public, anon;
grant execute on function public.quest_today() to authenticated, service_role;
grant execute on function public.quest_is_active(text, date) to authenticated, service_role;
