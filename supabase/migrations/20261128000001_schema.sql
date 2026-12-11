-- HIFZH WORLD 001: skema inti.
-- Setiap tabel langsung dikunci (RLS aktif + semua hak dicabut). Hak akses dibuka di file 003.

-- Schema private TIDAK diekspos ke Data API. Bank soal dan jawaban tinggal di sini.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create type public.app_role as enum ('player', 'admin', 'super_admin');
create type public.character_gender as enum ('ikhwan', 'akhwat');
create type public.match_status as enum ('waiting', 'starting', 'in_progress', 'finished', 'cancelled');
create type public.match_result as enum ('win', 'loss', 'draw', 'forfeit');
create type public.parkour_difficulty as enum ('beginner', 'intermediate', 'advanced', 'extreme', 'secret');

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  google_uid  text not null unique,
  email       text not null,
  username    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint username_format check (username is null or username ~ '^[A-Za-z0-9_]{3,20}$')
);
create unique index profiles_username_ci on public.profiles (lower(username));

-- Role dipisah dari profiles supaya tidak ada jalur update dari client.
create table public.user_roles (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  role       public.app_role not null default 'player',
  updated_at timestamptz not null default now()
);

create table public.characters (
  user_id            uuid primary key references public.profiles(id) on delete cascade,
  gender             public.character_gender not null,
  confirmed_at       timestamptz not null default now(),
  cinematic_seen_at  timestamptz
);

-- Katalog item. gender null = boleh untuk keduanya.
create table public.item_catalog (
  id       text primary key,
  gender   public.character_gender,
  slot     text not null check (slot in ('top', 'bottom', 'dress', 'head', 'bag', 'footwear')),
  label    text not null,
  is_free  boolean not null default true
);

create table public.character_customizations (
  user_id     uuid primary key references public.characters(user_id) on delete cascade,
  outfit      jsonb not null,                       -- { "slot": "item_id" }
  colors      jsonb not null default '{}'::jsonb,   -- { "slot": "#rrggbb" }
  updated_at  timestamptz not null default now()
);

create table public.player_inventory (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  item_id      text not null references public.item_catalog(id),
  acquired_at  timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table public.player_statistics (
  user_id            uuid primary key references public.profiles(id) on delete cascade,
  xp                 integer not null default 0 check (xp >= 0),
  level              integer not null default 1 check (level >= 1),
  matches_played     integer not null default 0 check (matches_played >= 0),
  matches_won        integer not null default 0 check (matches_won >= 0),
  matches_lost       integer not null default 0 check (matches_lost >= 0),
  matches_drawn      integer not null default 0 check (matches_drawn >= 0),
  parkour_finishes   integer not null default 0 check (parkour_finishes >= 0),
  updated_at         timestamptz not null default now()
);

create table public.quest_catalog (
  id           text primary key,
  title        text not null,
  description  text not null,
  is_daily     boolean not null default false,
  target       integer not null check (target > 0),
  xp_reward    integer not null check (xp_reward >= 0)  -- XP saja, tidak pernah Hifzh Points
);

create table public.player_quests (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  quest_id      text not null references public.quest_catalog(id),
  period_start  date not null default '1970-01-01',    -- tanggal untuk quest harian
  progress      integer not null default 0 check (progress >= 0),
  completed_at  timestamptz,
  claimed_at    timestamptz,
  primary key (user_id, quest_id, period_start)
);

create table public.matches (
  id            uuid primary key default gen_random_uuid(),
  arena_number  smallint not null check (arena_number between 1 and 10),
  status        public.match_status not null default 'waiting',
  winner_id     uuid references public.profiles(id) on delete set null,
  is_draw       boolean not null default false,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  constraint draw_has_no_winner check (not (is_draw and winner_id is not null))
);
-- Maksimal satu pertandingan aktif per arena.
create unique index one_active_match_per_arena on public.matches (arena_number)
  where status in ('waiting', 'starting', 'in_progress');

create table public.match_participants (
  match_id        uuid not null references public.matches(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  seat            smallint not null check (seat in (1, 2)),   -- hanya dua kursi
  display_name    text not null,                              -- nama saat bertanding
  correct_count   smallint not null default 0 check (correct_count between 0 and 5),
  total_time_ms   integer check (total_time_ms >= 0),
  juz_played      smallint[] not null default '{}' check (juz_played <@ array[28, 29, 30]::smallint[]),
  result          public.match_result,
  points_awarded  smallint not null default 0 check (points_awarded in (0, 30)),
  primary key (match_id, user_id),
  unique (match_id, seat),
  constraint only_winner_gets_points check (points_awarded = 0 or result is not distinct from 'win')
);
create index match_participants_user on public.match_participants (user_id);

-- Buku besar Hifzh Points. Satu pertandingan hanya bisa memberi poin SATU kali.
create table public.hifzh_points (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  match_id    uuid not null unique,
  points      smallint not null check (points = 30),
  awarded_at  timestamptz not null default now(),
  foreign key (match_id, user_id) references public.match_participants(match_id, user_id) on delete cascade
);
create index hifzh_points_user on public.hifzh_points (user_id);

create table private.question_bank (
  id              uuid primary key default gen_random_uuid(),
  juz             smallint not null check (juz in (28, 29, 30)),
  surah_number    smallint not null,
  surah_name      text not null,
  ayah_number     smallint not null check (ayah_number >= 1),
  prompt_text     text not null check (length(prompt_text) > 0),   -- potongan yang ditampilkan
  answer_text     text not null check (length(answer_text) > 0),   -- RAHASIA
  source_name     text not null,
  source_version  text not null,
  source_ref      text not null,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  constraint surah_matches_juz check (
    (juz = 28 and surah_number between 58 and 66) or
    (juz = 29 and surah_number between 67 and 77) or
    (juz = 30 and surah_number between 78 and 114)
  ),
  unique (surah_number, ayah_number, prompt_text)
);

create table private.question_history (
  match_id     uuid not null references public.matches(id) on delete cascade,
  round_number smallint not null check (round_number between 1 and 5),
  question_id  uuid not null references private.question_bank(id),
  asked_at     timestamptz not null default now(),
  primary key (match_id, round_number),
  unique (match_id, question_id)              -- tidak ada soal berulang dalam satu match
);
create index question_history_question on private.question_history (question_id, asked_at desc);

create table public.parkour_courses (
  id          text primary key,
  name        text not null,
  difficulty  public.parkour_difficulty not null
);

create table public.parkour_records (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  course_id   text not null references public.parkour_courses(id),
  time_ms     integer not null check (time_ms > 0),
  run_id      uuid not null unique,           -- cegah satu run disimpan dua kali
  recorded_at timestamptz not null default now()
);
create index parkour_records_board on public.parkour_records (course_id, time_ms);

create table public.user_blocks (
  blocker_id  uuid not null references public.profiles(id) on delete cascade,
  blocked_id  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.player_reports (
  id           bigint generated always as identity primary key,
  reporter_id  uuid not null references public.profiles(id) on delete cascade,
  reported_id  uuid not null references public.profiles(id) on delete cascade,
  reason       text not null check (reason in ('harassment', 'bad_language', 'cheating', 'inappropriate_name', 'other')),
  details      text check (length(details) <= 500),
  status       text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at   timestamptz not null default now(),
  check (reporter_id <> reported_id)
);

create table public.sanctions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('mute', 'ban')),
  reason      text not null,
  issued_by   uuid references public.profiles(id) on delete set null,
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table private.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,
  target_id  uuid,
  detail     jsonb not null default '{}'::jsonb,
  at         timestamptz not null default now()
);

-- Kunci semuanya: aktifkan RLS dan cabut hak bawaan (project lama memberi hak otomatis).
do $$
declare t record;
begin
  for t in select schemaname, tablename from pg_tables
           where (schemaname = 'public' and tablename in (
                   'profiles','user_roles','characters','item_catalog','character_customizations',
                   'player_inventory','player_statistics','quest_catalog','player_quests','matches',
                   'match_participants','hifzh_points','parkour_courses','parkour_records',
                   'user_blocks','player_reports','sanctions'))
              or schemaname = 'private'
  loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
    execute format('revoke all on table %I.%I from public, anon, authenticated', t.schemaname, t.tablename);
  end loop;
end $$;
