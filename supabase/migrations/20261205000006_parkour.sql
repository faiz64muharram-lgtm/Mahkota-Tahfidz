-- HIFZH WORLD 006: menyimpan hasil parkour. HANYA MENAMBAH: memakai tabel parkour_courses, parkour_records, dan
-- player_statistics yang sudah ada sejak migration 001 (tidak ada tabel baru, tidak ada yang dihapus). Aman dijalankan ulang.
-- Hasil ditulis HANYA oleh server game (service_role / secret key). Pemain hanya bisa membaca rekornya sendiri (policy own_select).

insert into public.parkour_courses (id, name, difficulty)
values ('utama', 'Parkour Utama', 'beginner') on conflict (id) do nothing;

create or replace function public.parkour_record(p_user uuid, p_course text, p_ms integer)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_old integer; v_best integer;
begin
  if p_ms < 12000 then raise exception 'waktu tidak masuk akal'; end if; -- sama dengan MIN_PLAUSIBLE_SECONDS di server
  select min(time_ms) into v_old from public.parkour_records where user_id = p_user and course_id = p_course;
  insert into public.parkour_records (user_id, course_id, time_ms, run_id) values (p_user, p_course, p_ms, gen_random_uuid());
  insert into public.player_statistics (user_id, parkour_finishes) values (p_user, 1)
  on conflict (user_id) do update set parkour_finishes = public.player_statistics.parkour_finishes + 1, updated_at = now();
  v_best := least(coalesce(v_old, p_ms), p_ms);
  return jsonb_build_object('best_ms', v_best, 'improved', v_old is null or p_ms < v_old);
end $$;
revoke execute on function public.parkour_record(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.parkour_record(uuid, text, integer) to service_role;

-- 10 rekor tercepat (satu per pemain). Nama = username publik.
create or replace function public.get_parkour_leaderboard(p_course text default 'utama', p_limit integer default 10)
returns table (rank bigint, username text, best_ms integer)
language sql stable security definer set search_path = ''
as $$
  with best as (select r.user_id, min(r.time_ms) as best_ms from public.parkour_records r where r.course_id = p_course group by r.user_id)
  select row_number() over (order by b.best_ms, b.user_id), coalesce(p.username, 'Santri'), b.best_ms
    from best b join public.profiles p on p.id = b.user_id order by b.best_ms, b.user_id limit least(greatest(p_limit, 1), 20);
$$;
revoke execute on function public.get_parkour_leaderboard(text, integer) from public, anon, authenticated;
grant execute on function public.get_parkour_leaderboard(text, integer) to authenticated;
