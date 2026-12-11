-- HIFZH WORLD 002: fungsi. Semua SECURITY DEFINER memakai search_path kosong.

-- Membuat/menyinkronkan profil pemain yang sedang login.
-- Google UID dibaca dari auth.identities, BUKAN dari user_metadata (bisa diubah user).
create or replace function public.ensure_profile()
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_google text;
  v_email  text;
  v_row    public.profiles;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select i.provider_id into v_google from auth.identities i
   where i.user_id = v_uid and i.provider = 'google' limit 1;
  if v_google is null then
    raise exception 'google_identity_required' using errcode = '42501';
  end if;

  select u.email into v_email from auth.users u where u.id = v_uid;

  insert into public.profiles (id, google_uid, email)
  values (v_uid, v_google, v_email)
  on conflict (id) do update
     set email = excluded.email, updated_at = now()
  returning * into v_row;

  insert into public.user_roles (user_id) values (v_uid) on conflict do nothing;
  insert into public.player_statistics (user_id) values (v_uid) on conflict do nothing;
  return v_row;
end $$;

create or replace function public.set_username(p_username text)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.profiles;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'username_invalid' using errcode = '22023';
  end if;
  -- Cegah peniruan admin/NPC. Hak admin sendiri TIDAK pernah ditentukan oleh nama.
  if regexp_replace(lower(p_username), '[_0-9]', '', 'g') ~ '(admin|moderator|faizmuharram|hifzhworld)' then
    raise exception 'username_reserved' using errcode = '22023';
  end if;
  begin
    update public.profiles set username = p_username, updated_at = now()
     where id = v_uid returning * into v_row;
  exception when unique_violation then
    raise exception 'username_taken' using errcode = '23505';
  end;
  if v_row.id is null then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;
  return v_row;
end $$;

-- Satu-satunya jalur menyimpan karakter. Memvalidasi gender, slot, kepemilikan,
-- dan kelengkapan pakaian (akhwat: wajib gamis/abaya + penutup kepala).
create or replace function public.save_character(
  p_gender public.character_gender, p_outfit jsonb, p_colors jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_slot text;
  v_item text;
  v_val  jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;
  if p_outfit is null or jsonb_typeof(p_outfit) <> 'object'
     or p_colors is null or jsonb_typeof(p_colors) <> 'object' then
    raise exception 'outfit_invalid' using errcode = '22023';
  end if;

  for v_slot, v_val in select key, value from jsonb_each(p_outfit) loop
    if jsonb_typeof(v_val) <> 'string' then
      raise exception 'outfit_invalid' using errcode = '22023';
    end if;
    v_item := v_val #>> '{}';
    if not exists (
      select 1 from public.item_catalog c
       where c.id = v_item and c.slot = v_slot
         and (c.gender is null or c.gender = p_gender)
         and (c.is_free or exists (select 1 from public.player_inventory i
                                    where i.user_id = v_uid and i.item_id = c.id))
    ) then
      raise exception 'item_not_allowed: %', v_item using errcode = '22023';
    end if;
  end loop;

  if p_gender = 'akhwat' and not (p_outfit ? 'dress' and p_outfit ? 'head') then
    raise exception 'outfit_incomplete' using errcode = '22023';
  end if;
  if p_gender = 'ikhwan' and not (p_outfit ? 'top' and p_outfit ? 'bottom') then
    raise exception 'outfit_incomplete' using errcode = '22023';
  end if;

  for v_slot, v_val in select key, value from jsonb_each(p_colors) loop
    if v_slot not in ('top','bottom','dress','head','bag','footwear')
       or jsonb_typeof(v_val) <> 'string' or (v_val #>> '{}') !~ '^#[0-9a-fA-F]{6}$' then
      raise exception 'color_invalid' using errcode = '22023';
    end if;
  end loop;

  insert into public.characters (user_id, gender) values (v_uid, p_gender)
  on conflict (user_id) do update set gender = excluded.gender, confirmed_at = now();

  insert into public.character_customizations (user_id, outfit, colors)
  values (v_uid, p_outfit, p_colors)
  on conflict (user_id) do update
     set outfit = excluded.outfit, colors = excluded.colors, updated_at = now();
end $$;

create or replace function public.mark_cinematic_seen()
returns void
language sql security definer set search_path = ''
as $$
  update public.characters set cinematic_seen_at = coalesce(cinematic_seen_at, now())
   where user_id = auth.uid();
$$;

-- Leaderboard publik: hanya nama dan total poin. Email dan Google UID tidak pernah keluar.
create or replace function public.get_hifzh_leaderboard(p_limit integer default 50)
returns table (rank bigint, username text, total_points bigint, wins bigint)
language sql stable security definer set search_path = ''
as $$
  select rank() over (order by sum(h.points) desc),
         p.username, sum(h.points)::bigint, count(*)::bigint
    from public.hifzh_points h
    join public.profiles p on p.id = h.user_id
   where p.username is not null
   group by p.id, p.username
   order by 3 desc, p.username
   limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

-- Ubah role: hanya super_admin menurut tabel user_roles, dan tercatat di audit log.
create or replace function public.set_user_role(p_target uuid, p_role public.app_role)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if not exists (select 1 from public.user_roles where user_id = v_uid and role = 'super_admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_target = v_uid then
    raise exception 'cannot_change_own_role' using errcode = '22023';
  end if;
  update public.user_roles set role = p_role, updated_at = now() where user_id = p_target;
  if not found then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;
  insert into private.audit_log (actor_id, action, target_id, detail)
  values (v_uid, 'set_role', p_target, jsonb_build_object('role', p_role));
end $$;

-- Helper RLS (security definer agar policy peserta tidak rekursif).
create or replace function public.is_match_participant(p_match uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.match_participants
                  where match_id = p_match and user_id = auth.uid());
$$;

-- Supabase memberi EXECUTE secara otomatis; cabut dulu lalu buka seperlunya.
do $$
declare f text;
begin
  foreach f in array array[
    'public.ensure_profile()',
    'public.set_username(text)',
    'public.save_character(public.character_gender, jsonb, jsonb)',
    'public.mark_cinematic_seen()',
    'public.get_hifzh_leaderboard(integer)',
    'public.set_user_role(uuid, public.app_role)',
    'public.is_match_participant(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
