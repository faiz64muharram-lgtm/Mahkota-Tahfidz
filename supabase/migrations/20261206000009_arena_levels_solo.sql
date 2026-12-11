-- MAHKOTA TAHFIDZ 009: username bebas, 15 arena per level juz, dan mode main sendiri.
-- HANYA MENAMBAH / melonggarkan aturan: tidak ada tabel atau data yang dihapus. Aman dijalankan ulang.

-- 1) Username bebas: 3-20 karakter, huruf/angka di awal dan akhir, di tengah boleh spasi _ . -
alter table public.profiles drop constraint if exists username_format;
alter table public.profiles add constraint username_format check (
  username is null or (username ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$' and username !~ '  ')
);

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
  if p_username is null or p_username !~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$' or p_username ~ '  ' then
    raise exception 'username_invalid' using errcode = '22023';
  end if;
  -- Cegah peniruan admin/NPC. Hak admin sendiri TIDAK pernah ditentukan oleh nama.
  if regexp_replace(lower(p_username), '[ _.0-9-]', '', 'g') ~ '(admin|moderator|faizmuharram|hifzhworld|mahkotatahfidz)' then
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

-- 2) Arena 1-15 (1-5 juz 30, 6-10 juz 30+29, 11-15 juz 30+29+28).
alter table public.matches drop constraint if exists matches_arena_number_check;
alter table public.matches add constraint matches_arena_number_check check (arena_number between 1 and 15);

-- Lima soal sesuai level arena. Level 1 = juz 30; 2 = juz 30 dan 29; 3 = juz 30, 29, dan 28.
-- Tiap juz di level itu muncul minimal sekali; sisanya acak di antara juz level itu.
create or replace function public.arena_pick_questions_level(p_users uuid[], p_level smallint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_set smallint[];
  v_juz smallint[];
  v_out jsonb;
begin
  if p_level is null or p_level not between 1 and 3 then
    raise exception 'level_invalid' using errcode = '22023';
  end if;
  v_set := case p_level when 1 then array[30]::smallint[] when 2 then array[29, 30]::smallint[] else array[28, 29, 30]::smallint[] end;
  v_juz := v_set;
  while cardinality(v_juz) < 5 loop
    v_juz := v_juz || v_set[1 + floor(random() * cardinality(v_set))::int];
  end loop;
  with quota as (
    select j as juz, count(*) as n from unnest(v_juz) as j group by j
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
     where q.is_active and q.answer_plain is not null and q.juz = any (v_set)
  )
  select jsonb_agg(jsonb_build_object(
           'id', r.id, 'juz', r.juz, 'surah', r.surah_number, 'surah_name', r.surah_name, 'ayah', r.ayah_number,
           'prompt', r.prompt_text, 'answer', r.answer_text, 'answer_plain', r.answer_plain,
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

-- 3) Main sendiri: 5 soal dari juz pilihan pemain. TIDAK memberi Hifzh Points (poin hanya dari pertandingan).
-- Jawaban benar disimpan di server dan baru dikirim setelah pemain menjawab soal itu.
create table if not exists private.solo_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  juz         smallint[] not null,
  questions   jsonb not null,        -- tiap soal: prompt, options[], correct (indeks), answer
  answered    smallint not null default 0,
  correct     smallint not null default 0,
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
alter table private.solo_sessions enable row level security;
create index if not exists solo_sessions_user_idx on private.solo_sessions (user_id, created_at desc);

create or replace function public.solo_start(p_juz smallint[])
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_juz smallint[];
  v_id uuid := gen_random_uuid();
  v_items jsonb := '[]'::jsonb;
  v_opts text[];
  v_dist text[];
  v_row record;
  v_n int := 0;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select coalesce(array_agg(distinct j order by j), array[]::smallint[]) into v_juz from unnest(coalesce(p_juz, array[]::smallint[])) as j;
  if cardinality(v_juz) = 0 or exists (select 1 from unnest(v_juz) j where j not in (28, 29, 30)) then
    raise exception 'juz_invalid' using errcode = '22023';
  end if;
  if (select count(*) from private.solo_sessions where user_id = v_uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'solo_rate' using errcode = '54000';
  end if;
  for v_row in
    select q.id, q.juz, q.surah_name, q.ayah_number, q.prompt_text, q.answer_text, q.answer_plain
      from private.question_bank q
     where q.is_active and q.answer_plain is not null and q.juz = any (v_juz)
     order by random() limit 40
  loop
    select coalesce(array_agg(d.answer_text), array[]::text[]) into v_dist from (
      select x.answer_text from (
        select distinct on (c.answer_plain) c.answer_text, c.answer_plain
          from private.question_bank c
         where c.is_active and c.answer_plain is not null and c.juz = v_row.juz and c.id <> v_row.id
           and c.answer_plain <> v_row.answer_plain
           and position(v_row.answer_plain in c.answer_plain) = 0 and position(c.answer_plain in v_row.answer_plain) = 0
           and abs(array_length(string_to_array(c.answer_text, ' '), 1) - array_length(string_to_array(v_row.answer_text, ' '), 1)) <= 1
         order by c.answer_plain) x
       order by random() limit 3) d;
    continue when cardinality(v_dist) <> 3;
    select array_agg(t order by random()) into v_opts from unnest(array[v_row.answer_text] || v_dist) as t;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'juz', v_row.juz, 'surah_name', v_row.surah_name, 'ayah', v_row.ayah_number, 'prompt', v_row.prompt_text,
      'options', to_jsonb(v_opts), 'correct', array_position(v_opts, v_row.answer_text) - 1, 'answer', v_row.answer_text));
    v_n := v_n + 1;
    exit when v_n = 5;
  end loop;
  if v_n <> 5 then raise exception 'bank_insufficient' using errcode = 'P0002'; end if;
  insert into private.solo_sessions (id, user_id, juz, questions) values (v_id, v_uid, v_juz, v_items);
  -- Yang dikirim ke pemain: TANPA indeks dan teks jawaban benar.
  return jsonb_build_object('session', v_id, 'questions', (
    select jsonb_agg(jsonb_build_object('juz', e -> 'juz', 'surah_name', e -> 'surah_name', 'ayah', e -> 'ayah',
                                         'prompt', e -> 'prompt', 'options', e -> 'options') order by n)
      from jsonb_array_elements(v_items) with ordinality as t(e, n)));
end $$;

-- Jawab soal ke-n (harus berurutan). Baru di sini jawaban benar dibuka.
create or replace function public.solo_answer(p_session uuid, p_n smallint, p_choice smallint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_s private.solo_sessions;
  v_q jsonb;
  v_ok boolean;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_s from private.solo_sessions where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'solo_missing' using errcode = 'P0002'; end if;
  if v_s.finished_at is not null or p_n <> v_s.answered + 1 or p_n not between 1 and 5 then
    raise exception 'solo_order' using errcode = '22023';
  end if;
  if p_choice is null or p_choice not between -1 and 3 then raise exception 'solo_choice' using errcode = '22023'; end if;
  v_q := v_s.questions -> (p_n - 1);
  v_ok := p_choice = (v_q ->> 'correct')::int;   -- -1 = waktu habis / lewati
  update private.solo_sessions
     set answered = p_n, correct = correct + case when v_ok then 1 else 0 end,
         finished_at = case when p_n = 5 then now() else null end
   where id = p_session;
  return jsonb_build_object('correct', v_ok, 'correct_index', (v_q ->> 'correct')::int, 'answer', v_q ->> 'answer',
                            'score', v_s.correct + case when v_ok then 1 else 0 end, 'finished', p_n = 5);
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.solo_start(smallint[])', 'public.solo_answer(uuid, smallint, smallint)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke execute on function public.arena_pick_questions_level(uuid[], smallint) from public, anon, authenticated;
  grant execute on function public.arena_pick_questions_level(uuid[], smallint) to service_role;
end $$;
