-- HIFZH WORLD 008: bundle khusus (100/200/300 Hifzh Points) dan pet hadiah misi.
-- HANYA MENAMBAH: baris katalog item, dua tabel baru (pets, player_pets), kolom active_pet, dan fungsi. Aman dijalankan ulang.
-- Kepemilikan item/pet hanya bisa diberikan oleh fungsi di bawah (dari data yang ditulis server), bukan oleh client.

-- ---------------------------------------------------------------------------------------------
-- Bundle khusus: item terkunci (is_free = false). save_character yang sudah ada otomatis menolak item
-- yang belum ada di player_inventory, jadi client tidak bisa memakainya tanpa membukanya dulu.
insert into public.item_catalog (id, gender, slot, label, is_free) values
  ('koko_b100',  'ikhwan', 'top',   'Koko Santri Berprestasi',    false),
  ('peci_b100',  'ikhwan', 'head',  'Peci Santri Berprestasi',    false),
  ('gamis_b100', 'akhwat', 'dress', 'Gamis Santri Berprestasi',   false),
  ('khimar_b100','akhwat', 'head',  'Khimar Santri Berprestasi',  false),
  ('tas_b100',   null,     'bag',   'Tas Santri Berprestasi',     false),
  ('koko_b200',  'ikhwan', 'top',   'Koko Hafizh Muda',           false),
  ('peci_b200',  'ikhwan', 'head',  'Peci Hafizh Muda',           false),
  ('gamis_b200', 'akhwat', 'dress', 'Gamis Hafizh Muda',          false),
  ('khimar_b200','akhwat', 'head',  'Khimar Hafizh Muda',         false),
  ('tas_b200',   null,     'bag',   'Tas Hafizh Muda',            false),
  ('koko_b300',  'ikhwan', 'top',   'Koko Penjaga Al-Qur''an',    false),
  ('peci_b300',  'ikhwan', 'head',  'Peci Penjaga Al-Qur''an',    false),
  ('gamis_b300', 'akhwat', 'dress', 'Gamis Penjaga Al-Qur''an',   false),
  ('khimar_b300','akhwat', 'head',  'Khimar Penjaga Al-Qur''an',  false),
  ('tas_b300',   null,     'bag',   'Tas Penjaga Al-Qur''an',     false)
on conflict (id) do nothing;

-- Membuka bundle sesuai total Hifzh Points milik pemain (poin hanya ditulis server lewat arena_finish_match).
-- Idempotent. Mengembalikan semua id item bundle yang dimiliki pemain setelah pengecekan.
create or replace function public.claim_point_bundles()
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_points integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select coalesce(sum(points), 0) into v_points from public.hifzh_points where user_id = v_uid;
  insert into public.player_inventory (user_id, item_id)
  select v_uid, c.id from public.item_catalog c
   where c.id ~ '_b(100|200|300)$' and not c.is_free and v_points >= substring(c.id from '_b(\d+)$')::integer
  on conflict do nothing;
  return array(select i.item_id from public.player_inventory i where i.user_id = v_uid and i.item_id ~ '_b(100|200|300)$' order by i.item_id);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Pet hadiah misi.
create table if not exists public.pets (
  id text primary key check (id ~ '^[a-z0-9_]{1,30}$'),
  name text not null,
  reward_quest text references public.quest_catalog (id),
  sort_order integer not null default 0
);
create table if not exists public.player_pets (
  user_id uuid not null references public.profiles (id) on delete cascade,
  pet_id text not null references public.pets (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, pet_id)
);
alter table public.characters add column if not exists active_pet text references public.pets (id);

alter table public.pets enable row level security;
alter table public.player_pets enable row level security;
revoke all on public.pets, public.player_pets from anon, authenticated;
grant select on public.pets, public.player_pets to authenticated;
drop policy if exists pets_select on public.pets;
create policy pets_select on public.pets for select to authenticated using (true);
drop policy if exists own_select on public.player_pets;
create policy own_select on public.player_pets for select to authenticated using (user_id = (select auth.uid()));

insert into public.pets (id, name, reward_quest, sort_order) values
  ('kucing',  'Kucing Santri',  'daily_arena_win',  1),
  ('merpati', 'Merpati Putih',  'daily_parkour',    2),
  ('kelinci', 'Kelinci Taman',  'daily_checkpoint', 3),
  ('domba',   'Domba Kecil',    'daily_arena_play', 4)
on conflict (id) do nothing;

-- Pet diberikan SEKALI saat quest hadiahnya pertama kali diselesaikan. Menimpa quest_event dari migration 007
-- (perilaku lama tetap sama; hanya menambah pemberian pet) dan mengembalikan pet baru bila ada.
create or replace function public.quest_event(p_user uuid, p_event text, p_amount integer default 1)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_quest text; v_target integer; v_xp integer; v_day date := (now() at time zone 'UTC')::date;
  v_progress integer; v_done boolean := false; v_gained integer := 0; v_was_done boolean; v_pet text;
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
    insert into public.player_pets (user_id, pet_id)
    select p_user, p.id from public.pets p where p.reward_quest = v_quest
    on conflict do nothing returning pet_id into v_pet;
  else
    update public.player_quests set progress = v_progress where user_id = p_user and quest_id = v_quest and period_start = v_day;
  end if;
  return jsonb_build_object('completed', v_done, 'xp', v_gained, 'pet', v_pet);
end $$;

-- Daftar pet pemain: semua pet, mana yang sudah dimiliki, dan misi hadiahnya.
create or replace function public.get_my_pets()
returns table (id text, name text, quest_title text, owned boolean, active boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, q.title, pp.pet_id is not null, coalesce(ch.active_pet = p.id, false)
    from public.pets p
    left join public.quest_catalog q on q.id = p.reward_quest
    left join public.player_pets pp on pp.pet_id = p.id and pp.user_id = (select auth.uid())
    left join public.characters ch on ch.user_id = (select auth.uid())
   order by p.sort_order;
$$;

-- Memilih pet yang menemani (null = tanpa pet). Hanya pet yang dimiliki.
create or replace function public.set_active_pet(p_pet text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_pet is not null and not exists (select 1 from public.player_pets where user_id = v_uid and pet_id = p_pet) then
    raise exception 'pet_not_owned' using errcode = '22023';
  end if;
  update public.characters set active_pet = p_pet where user_id = v_uid;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.claim_point_bundles()', 'public.get_my_pets()', 'public.set_active_pet(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke execute on function public.quest_event(uuid, text, integer) from public, anon, authenticated;
  grant execute on function public.quest_event(uuid, text, integer) to service_role;
end $$;
