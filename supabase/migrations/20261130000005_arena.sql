-- HIFZH WORLD 005: arena tahfidz. HANYA MENAMBAH: tidak ada tabel atau data yang dihapus.
-- Aman dijalankan ulang.

-- Jawaban tanpa harakat, untuk mencocokkan ketikan. Soal tanpa kolom ini tidak dipakai.
alter table private.question_bank add column if not exists answer_plain text;

-- Jumlah soal siap pakai per juz.
create or replace function public.arena_question_count()
returns table (juz smallint, total bigint)
language sql stable security definer set search_path = ''
as $$
  select q.juz, count(*) from private.question_bank q
   where q.is_active and q.answer_plain is not null group by q.juz order by q.juz;
$$;

-- Lima soal: minimal satu dari tiap juz, dua sisanya juz acak.
-- Soal yang belum pernah atau paling lama tidak dilihat kedua pemain didahulukan.
create or replace function public.arena_pick_questions(p_users uuid[])
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_extra smallint[] := array[(28 + floor(random() * 3))::smallint, (28 + floor(random() * 3))::smallint];
  v_out jsonb;
begin
  with quota as (
    select j::smallint as juz, count(*) as n
      from unnest(array[28, 29, 30]::smallint[] || v_extra) as j group by j
  ), seen as (
    select h.question_id, max(h.asked_at) as last_at
      from private.question_history h
      join public.match_participants p on p.match_id = h.match_id
     where p.user_id = any (p_users)
     group by h.question_id
  ), ranked as (
    select q.id, q.juz, q.surah_number, q.surah_name, q.ayah_number, q.prompt_text, q.answer_text, q.answer_plain,
           row_number() over (partition by q.juz order by s.last_at asc nulls first, random()) as rn
      from private.question_bank q
      left join seen s on s.question_id = q.id
     where q.is_active and q.answer_plain is not null
  )
  select jsonb_agg(jsonb_build_object(
           'id', r.id, 'juz', r.juz, 'surah', r.surah_number, 'surah_name', r.surah_name, 'ayah', r.ayah_number,
           'prompt', r.prompt_text, 'answer', r.answer_text, 'answer_plain', r.answer_plain,
           -- Pengecoh = lanjutan ayat ASLI dari soal lain di juz yang sama (panjang mirip), bukan teks buatan.
           'distractors', (select coalesce(jsonb_agg(d.answer_text), '[]'::jsonb) from (
              select x.answer_text from (
                select distinct on (c.answer_plain) c.answer_text, c.answer_plain
                  from private.question_bank c
                 where c.is_active and c.answer_plain is not null and c.juz = r.juz and c.id <> r.id
                   and c.answer_plain <> r.answer_plain
                   and position(r.answer_plain in c.answer_plain) = 0 and position(c.answer_plain in r.answer_plain) = 0
                   and abs(array_length(string_to_array(c.answer_text, ' '), 1) - array_length(string_to_array(r.answer_text, ' '), 1)) <= 1
                 order by c.answer_plain) x
               order by random() limit 3) d)) order by random())
    into v_out
    from ranked r join quota using (juz)
   where r.rn <= quota.n;
  if v_out is null or jsonb_array_length(v_out) <> 5
     or exists (select 1 from jsonb_array_elements(v_out) e where jsonb_array_length(e -> 'distractors') <> 3) then
    raise exception 'bank_insufficient' using errcode = 'P0002';
  end if;
  return v_out;
end $$;

-- Membuat pertandingan, dua peserta, dan riwayat lima soal sekaligus (semua atau tidak sama sekali).
create or replace function public.arena_start_match(
  p_match uuid, p_arena smallint, p_players jsonb, p_questions uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) <> 2
     or coalesce(array_length(p_questions, 1), 0) <> 5 then
    raise exception 'match_invalid' using errcode = '22023';
  end if;
  insert into public.matches (id, arena_number, status, started_at) values (p_match, p_arena, 'in_progress', now());
  insert into public.match_participants (match_id, user_id, seat, display_name)
  select p_match, (x ->> 'user_id')::uuid, (x ->> 'seat')::smallint, left(x ->> 'name', 40)
    from jsonb_array_elements(p_players) as x;
  insert into private.question_history (match_id, round_number, question_id)
  select p_match, n, q from unnest(p_questions) with ordinality as u(q, n);
end $$;

-- Menutup pertandingan secara atomik. Satu pertandingan hanya bisa ditutup SATU kali.
-- Mengembalikan false bila sudah ditutup sebelumnya (aman untuk dicoba ulang).
create or replace function public.arena_finish_match(p_match uuid, p_winner uuid, p_is_draw boolean, p_results jsonb)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.match_status;
  v_row record;
  v_count int := 0;
  v_winners int := 0;
begin
  select status into v_status from public.matches where id = p_match for update;
  if not found then raise exception 'match_missing' using errcode = 'P0002'; end if;
  if v_status <> 'in_progress' then return false; end if;
  if p_is_draw is null or (p_is_draw and p_winner is not null) or (not p_is_draw and p_winner is null)
     or jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) <> 2 then
    raise exception 'result_invalid' using errcode = '22023';
  end if;

  for v_row in
    select (x ->> 'user_id')::uuid as user_id, (x ->> 'correct')::smallint as correct,
           (x ->> 'time_ms')::integer as time_ms, (x ->> 'result')::public.match_result as result,
           (x ->> 'points')::smallint as points,
           array(select value::smallint from jsonb_array_elements_text(x -> 'juz')) as juz
      from jsonb_array_elements(p_results) as x
  loop
    -- Aturan: seri -> keduanya draw; selain itu pemenang 'win' dan lawannya 'loss' atau 'forfeit'.
    -- Poin hanya untuk pemenang yang menjawab benar minimal satu soal.
    if v_row.result is null or v_row.points is null
       or (p_is_draw and (v_row.result <> 'draw' or v_row.points <> 0))
       or (not p_is_draw and v_row.user_id = p_winner and (v_row.result <> 'win'
            or v_row.points <> (case when v_row.correct > 0 then 30 else 0 end)))
       or (not p_is_draw and v_row.user_id <> p_winner and (v_row.result not in ('loss', 'forfeit') or v_row.points <> 0)) then
      raise exception 'result_invalid' using errcode = '22023';
    end if;
    update public.match_participants
       set correct_count = v_row.correct, total_time_ms = v_row.time_ms, juz_played = v_row.juz,
           result = v_row.result, points_awarded = v_row.points
     where match_id = p_match and user_id = v_row.user_id and result is null;
    if not found then raise exception 'not_a_participant' using errcode = '22023'; end if;
    v_count := v_count + 1;
    if v_row.result = 'win' then v_winners := v_winners + 1; end if;
    update public.player_statistics
       set matches_played = matches_played + 1,
           matches_won = matches_won + (v_row.result = 'win')::int,
           matches_lost = matches_lost + (v_row.result in ('loss', 'forfeit'))::int,
           matches_drawn = matches_drawn + (v_row.result = 'draw')::int,
           updated_at = now()
     where user_id = v_row.user_id;
    if v_row.points = 30 then
      insert into public.hifzh_points (user_id, match_id, points) values (v_row.user_id, p_match, 30);
    end if;
  end loop;
  if v_count <> 2 or v_winners <> (case when p_is_draw then 0 else 1 end) then
    raise exception 'result_invalid' using errcode = '22023';
  end if;
  update public.matches set status = 'finished', winner_id = p_winner, is_draw = p_is_draw, finished_at = now()
   where id = p_match;
  return true;
end $$;

-- Membatalkan satu pertandingan tanpa hasil dan tanpa poin.
create or replace function public.arena_cancel_match(p_match uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.matches set status = 'cancelled', finished_at = now()
   where id = p_match and status in ('waiting', 'starting', 'in_progress');
  return found;
end $$;

-- Dipanggil saat server menyala: pertandingan yang terputus tidak boleh mengunci arena selamanya.
-- Mengasumsikan hanya SATU server game.
create or replace function public.arena_cancel_open_matches()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  update public.matches set status = 'cancelled', finished_at = now()
   where status in ('waiting', 'starting', 'in_progress');
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Papan peringkat: pemain tanpa username memakai nama saat bertanding (tanda tangan fungsi tetap).
create or replace function public.get_hifzh_leaderboard(p_limit integer default 50)
returns table (rank bigint, username text, total_points bigint, wins bigint)
language sql stable security definer set search_path = ''
as $$
  with totals as (
    select h.user_id, sum(h.points)::bigint as points, count(*)::bigint as wins
      from public.hifzh_points h group by h.user_id
  )
  select rank() over (order by t.points desc),
         coalesce(p.username, (select m.display_name from public.match_participants m
                                 join public.matches x on x.id = m.match_id
                                where m.user_id = t.user_id and x.status = 'finished' order by x.finished_at desc nulls last limit 1), 'Santri'),
         t.points, t.wins
    from totals t join public.profiles p on p.id = t.user_id
   order by 3 desc, 2
   limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

-- Ringkasan poin milik sendiri (dihitung di database, tidak terpotong batas baris Data API).
create or replace function public.get_my_hifzh_points()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(points), 0)::bigint from public.hifzh_points where user_id = auth.uid();
$$;

create or replace function public.get_my_match_history(p_limit integer default 20)
returns table (match_id uuid, finished_at timestamptz, arena_number smallint, opponent_name text,
               result public.match_result, my_correct smallint, opponent_correct smallint,
               total_time_ms integer, juz_played smallint[], points smallint)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.finished_at, m.arena_number, o.display_name, me.result, me.correct_count, o.correct_count,
         me.total_time_ms, me.juz_played, me.points_awarded
    from public.match_participants me
    join public.matches m on m.id = me.match_id and m.status = 'finished'
    join public.match_participants o on o.match_id = me.match_id and o.user_id <> me.user_id
   where me.user_id = auth.uid()
   order by m.finished_at desc
   limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

-- Hak akses: fungsi arena HANYA untuk server (service_role / secret key). Pemain tidak bisa memanggilnya.
do $$
declare f text;
begin
  foreach f in array array[
    'public.arena_question_count()', 'public.arena_pick_questions(uuid[])',
    'public.arena_start_match(uuid, smallint, jsonb, uuid[])', 'public.arena_finish_match(uuid, uuid, boolean, jsonb)',
    'public.arena_cancel_match(uuid)', 'public.arena_cancel_open_matches()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array[
    'public.get_hifzh_leaderboard(integer)', 'public.get_my_hifzh_points()', 'public.get_my_match_history(integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
