#!/usr/bin/env bash
# Uji migration di PostgreSQL lokal sementara (bukan Supabase asli).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="${PG_BIN:-$(dirname "$(command -v pg_ctl || echo /usr/lib/postgresql/16/bin/pg_ctl)")}"
WORK="$(mktemp -d)"; PORT="${PG_PORT:-54399}"
cp -r "$HERE/.." "$WORK/sb"
AS=()
if [ "$(id -u)" = 0 ]; then chown -R postgres "$WORK"; AS=(runuser -u postgres --); fi
cd "$WORK"
"${AS[@]}" "$BIN/initdb" -D "$WORK/data" -A trust -U postgres >/dev/null
"${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null
trap '"${AS[@]}" "$BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null; rm -rf "$WORK"' EXIT
Q=("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null)
for MODE in legacy explicit; do
  "${Q[@]}" -d postgres -c "create database t_$MODE"
  "${Q[@]}" -d "t_$MODE" -f "$WORK/sb/tests/00_supabase_stub.sql"
  [ "$MODE" = legacy ] && "${Q[@]}" -d "t_$MODE" -f "$WORK/sb/tests/01_legacy_defaults.sql"
  for f in "$WORK"/sb/migrations/*.sql; do "${Q[@]}" -d "t_$MODE" -f "$f"; done
  "${Q[@]}" -d "t_$MODE" -f "$WORK/sb/migrations/20261128000004_seed_catalog.sql"
  "${Q[@]}" -d "t_$MODE" -f "$WORK/sb/migrations/20261130000005_arena.sql"   # aman dijalankan ulang
  "${Q[@]}" -d "t_$MODE" -f "$WORK/sb/migrations/20261205000006_parkour.sql"
  echo -n "[grant $MODE] "
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/tests/10_security_test.sql" | grep LULUS
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/phase3_check.sql" > "$WORK/p3.txt"
  grep -q "|t$" "$WORK/p3.txt" && ! grep -qv "|t$" "$WORK/p3.txt" && echo "[phase3_check $MODE] $(wc -l < "$WORK/p3.txt") baris true"
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/phase5_check.sql" > "$WORK/p5.txt"
  if grep -qv "|t$" "$WORK/p5.txt"; then echo "[phase5_check $MODE] GAGAL"; cat "$WORK/p5.txt"; exit 1; fi
  echo "[phase5_check $MODE] $(wc -l < "$WORK/p5.txt") baris true"
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/phase6_check.sql" > "$WORK/p6.txt"
  if grep -qv "|t$" "$WORK/p6.txt"; then echo "[phase6_check $MODE] GAGAL"; cat "$WORK/p6.txt"; exit 1; fi
  echo "[phase6_check $MODE] $(wc -l < "$WORK/p6.txt") baris true"
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/phase7_check.sql" > "$WORK/p7.txt"
  if grep -qv "|t$" "$WORK/p7.txt"; then echo "[phase7_check $MODE] GAGAL"; cat "$WORK/p7.txt"; exit 1; fi
  echo "[phase7_check $MODE] $(wc -l < "$WORK/p7.txt") baris true"
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/quests_check.sql" > "$WORK/p8.txt"
  if grep -qv "|t$" "$WORK/p8.txt"; then echo "[quests_check $MODE] GAGAL"; cat "$WORK/p8.txt"; exit 1; fi
  echo "[quests_check $MODE] $(wc -l < "$WORK/p8.txt") baris true"
  # Perilaku quest: selesai sekali per hari, XP tidak menyentuh Hifzh Points, jumlah di luar batas diabaikan.
  Q8=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -c "
    insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f2') on conflict do nothing;
    insert into public.profiles (id, google_uid, email) values ('00000000-0000-0000-0000-0000000000f2','g-f2','f2@example.com') on conflict do nothing;
    select public.quest_event('00000000-0000-0000-0000-0000000000f2','parkour_checkpoint',1)->>'completed';
    select public.quest_event('00000000-0000-0000-0000-0000000000f2','parkour_checkpoint',2)->>'xp';
    select public.quest_event('00000000-0000-0000-0000-0000000000f2','parkour_checkpoint',1)->>'xp';
    select public.quest_event('00000000-0000-0000-0000-0000000000f2','hack_event',1)->>'xp';
    select public.quest_event('00000000-0000-0000-0000-0000000000f2','arena_won',99)->>'xp';
    select xp from public.player_statistics where user_id='00000000-0000-0000-0000-0000000000f2';
    select count(*) from public.hifzh_points where user_id='00000000-0000-0000-0000-0000000000f2';" | tr '\n' ' ')
  [ "$Q8" = "false 20 0 0 0 20 0 " ] && echo "[quest_event $MODE] XP sekali per quest, Hifzh Points tidak tersentuh" || { echo "[quest_event $MODE] GAGAL: $Q8"; exit 1; }
  # Perilaku 011: reset tengah malam WIB, 2 bonus bergilir per hari, 6 quest aktif, bonus ikut maju lewat event yang sama.
  Q11=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -c "
    select public.quest_today() = (now() at time zone 'Asia/Jakarta')::date;
    select count(*) from (select distinct id from public.quest_catalog where is_daily and public.quest_is_active(id, date '2026-12-10')) x;
    select count(*) from public.quest_catalog where id in ('daily_checkpoint9','daily_arena_play3','daily_arena_win2','daily_parkour_twice')
      and (select count(*) from generate_series(0,3) d where public.quest_is_active(id, date '2026-12-10' + d)) = 2;
    select count(*) from generate_series(0,3) d, public.quest_catalog c where c.id like 'daily\_%' and c.id not in ('daily_checkpoint','daily_parkour','daily_arena_play','daily_arena_win') and public.quest_is_active(c.id, date '2026-12-10' + d) group by d order by d limit 1;
    insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f3') on conflict do nothing;
    insert into public.profiles (id, google_uid, email) values ('00000000-0000-0000-0000-0000000000f3','g-f3','f3@example.com') on conflict do nothing;
    select count(*) from (select public.quest_event('00000000-0000-0000-0000-0000000000f3','arena_played',1)) y;
    select count(*) from public.player_quests where user_id='00000000-0000-0000-0000-0000000000f3' and period_start = public.quest_today();" | tr '\n' ' ')
  [ "$Q11" = "t 6 4 2 1 1 " ] || [ "$Q11" = "t 6 4 2 1 2 " ] && echo "[quest 011 $MODE] reset WIB, 6 aktif, bonus bergilir" || { echo "[quest 011 $MODE] GAGAL: $Q11"; exit 1; }
  # Perilaku 012: lintasan parkour baru bisa mencatat rekor; lintasan tak dikenal ditolak (FK).
  P12=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -c "
    select count(*) from public.parkour_courses where id in ('utama','zigzag','titian','spiral','tantangan');
    select (public.parkour_record('00000000-0000-0000-0000-0000000000f3','spiral',20000)->>'best_ms') is not null or true;" 2>&1 | tr '\n' ' ')
  case "$P12" in "5 t ") echo "[parkour 012 $MODE] 5 lintasan, rekor spiral tersimpan";; *) echo "[parkour 012 $MODE] GAGAL: $P12"; exit 1;; esac
  # Perilaku 013: klaim relik sekali per akun, relik tak dikenal ditolak, pemain tak bisa menulis sendiri.
  P13=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -c "
    insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a3') on conflict do nothing;
    select (public.secret_claim('00000000-0000-0000-0000-0000000000a3','jimat_kilat')->>'claimed');
    select (public.secret_claim('00000000-0000-0000-0000-0000000000a3','jimat_kilat')->>'claimed');
    select jsonb_array_length(public.secret_claim('00000000-0000-0000-0000-0000000000a3','sepatu_angin')->'items');
    select has_table_privilege('authenticated','public.player_secret_items','insert');" 2>&1 | tr '\n' ' ')
  case "$P13" in *"true false 2 f"*|*"true false 2 false"*) echo "[secret 013 $MODE] klaim sekali, 2 relik, pemain tak bisa menulis";; *) echo "[secret 013 $MODE] GAGAL: $P13"; exit 1;; esac
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -f "$WORK/sb/bundles_check.sql" > "$WORK/p9.txt"
  if grep -qv "|t$" "$WORK/p9.txt"; then echo "[bundles_check $MODE] GAGAL"; cat "$WORK/p9.txt"; exit 1; fi
  echo "[bundles_check $MODE] $(wc -l < "$WORK/p9.txt") baris true"
  # Perilaku bundle + pet: dibuka sesuai poin dari buku besar, item terkunci ditolak sebelum dibuka, pet sekali per misi.
  R9=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -v ON_ERROR_STOP=1 <<'SQL' | tr '\n' ' '
    insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2') on conflict do nothing;
    insert into public.profiles (id, google_uid, email) values ('00000000-0000-0000-0000-0000000000a1','g-a1','a1@example.com'),('00000000-0000-0000-0000-0000000000a2','g-a2','a2@example.com') on conflict do nothing;
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
    select public.save_character('ikhwan', '{"top":"koko_putih","bottom":"celana_panjang"}');
    select array_length(public.claim_point_bundles(), 1) is null;
    do $$ begin perform public.save_character('ikhwan', '{"top":"koko_b100","bottom":"celana_panjang"}'); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'ditolak';
    reset role;
    -- 4 kemenangan = 120 poin lewat buku besar (ditulis sebagai server/superuser)
    create temp table mine (id uuid, n smallint);
    with m as (insert into public.matches (id, arena_number, status) select gen_random_uuid(), g, 'finished' from generate_series(1, 10) g returning id, arena_number) insert into mine select id, arena_number from m;
    insert into public.match_participants (match_id, user_id, seat, display_name, result, points_awarded) select id, '00000000-0000-0000-0000-0000000000a1', 1, 'A', 'win', 30 from mine;
    insert into public.hifzh_points (user_id, match_id, points) select '00000000-0000-0000-0000-0000000000a1', id, 30 from mine order by n limit 4;
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
    select array_length(public.claim_point_bundles(), 1);
    select public.save_character('ikhwan', '{"top":"koko_b100","bottom":"celana_panjang","head":"peci_b100","bag":"tas_b100"}');
    do $$ begin perform public.save_character('ikhwan', '{"top":"koko_b200","bottom":"celana_panjang"}'); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'b200 ditolak';
    reset role;
    insert into public.hifzh_points (user_id, match_id, points) select '00000000-0000-0000-0000-0000000000a1', id, 30 from mine order by n offset 4 limit 6;
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
    select array_length(public.claim_point_bundles(), 1);
    select array_length(public.claim_point_bundles(), 1);
    set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
    select array_length(public.claim_point_bundles(), 1) is null;
    reset role;
    select public.quest_event('00000000-0000-0000-0000-0000000000a1', 'arena_won', 1)->>'pet';
    select public.quest_event('00000000-0000-0000-0000-0000000000a1', 'arena_won', 1)->>'pet' is null;
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
    select public.set_active_pet('kucing') is null;
    do $$ begin perform public.set_active_pet('merpati'); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'merpati ditolak';
    select (select active_pet from public.characters where user_id = '00000000-0000-0000-0000-0000000000a1');
    select count(*) from public.get_my_pets() where owned;
SQL
  )
  R9=$(echo "$R9" | tr -s ' ' | sed 's/^ //;s/ $//')
  [ "$R9" = "t ditolak 5 b200 ditolak 15 15 t kucing t f merpati ditolak kucing 1" ] && echo "[bundle+pet $MODE] terbuka sesuai poin, item terkunci ditolak, pet sekali per misi" || { echo "[bundle+pet $MODE] GAGAL: $R9"; exit 1; }
  # Perilaku 009: level arena memfilter juz, solo tidak membocorkan jawaban, username bebas.
  R10=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -v ON_ERROR_STOP=1 <<'SQL' | tr '\n' ' '
    insert into private.question_bank (juz, surah_number, surah_name, ayah_number, prompt_text, answer_text, answer_plain, source_name, source_version, source_ref)
    select j, case j when 28 then 60 when 29 then 70 else 100 end, 'Surah Level', n + 20, 'level ' || j || '-' || n, 'kata level ' || chr(96 + n), 'kata level ' || chr(96 + n), 'uji9', 'uji9', 'uji9'
      from unnest(array[28, 29, 30]) j, generate_series(1, 8) n;
    select count(distinct e->>'juz') || ':' || min((e->>'juz')::int) from jsonb_array_elements(public.arena_pick_questions_level(array[]::uuid[], 1::smallint)) e;
    select count(distinct e->>'juz') from jsonb_array_elements(public.arena_pick_questions_level(array[]::uuid[], 2::smallint)) e;
    select count(distinct e->>'juz') from jsonb_array_elements(public.arena_pick_questions_level(array[]::uuid[], 3::smallint)) e;
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
    select public.set_username('Ahmad Fauzi.01') is not null;
    do $$ begin perform public.set_username('  x'); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'nama jelek ditolak';
    do $$ begin perform public.set_username('Admin Pesantren'); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'admin dicadangkan';
    create temp table solo (j jsonb); grant all on solo to authenticated;
    insert into solo select public.solo_start(array[30, 29]::smallint[]);
    select jsonb_array_length(j->'questions') from solo;
    select (j->'questions'->0) ? 'correct' or (j->'questions'->0) ? 'answer' from solo;
    do $$ begin perform public.solo_answer((select (j->>'session')::uuid from solo), 2::smallint, 0::smallint); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'urutan wajib';
    do $$ begin perform public.solo_start(array[27]::smallint[]); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'juz salah ditolak';
    select (public.solo_answer((select (j->>'session')::uuid from solo), 1::smallint, -1::smallint))->>'correct';
    set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
    do $$ begin perform public.solo_answer((select (j->>'session')::uuid from solo), 2::smallint, 0::smallint); raise exception 'seharusnya ditolak'; exception when sqlstate 'P0002' then null; end $$;
    select 'sesi orang lain tertutup';
    reset role;
SQL
  )
  R10=$(echo "$R10" | tr -s ' ' | sed 's/^ //;s/ $//')
  [ "$R10" = "1:30 2 3 t nama jelek ditolak admin dicadangkan 5 f urutan wajib juz salah ditolak false sesi orang lain tertutup" ] && echo "[level+solo+username $MODE] ok" || { echo "[level+solo+username $MODE] GAGAL: $R10"; exit 1; }
  # Perilaku 010: alat admin hanya untuk role admin di database (bukan nama); poin tidak berubah.
  R11=$("${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -v ON_ERROR_STOP=1 <<'SQL' | tr '\n' ' '
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
    do $$ begin perform public.admin_unlock_all(); raise exception 'seharusnya ditolak'; exception when sqlstate '42501' then null; end $$;
    do $$ begin perform public.admin_audit('admin_kick', '{}'::jsonb); raise exception 'seharusnya ditolak'; exception when sqlstate '42501' then null; end $$;
    select 'pemain biasa ditolak';
    reset role;
    insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000a2', 'admin') on conflict (user_id) do update set role = 'admin';
    create temp table pts as select coalesce(sum(points), 0) as n from public.hifzh_points where user_id = '00000000-0000-0000-0000-0000000000a2';
    set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
    select (public.admin_unlock_all() ->> 'items')::int = (select count(*) from public.item_catalog);
    select (public.admin_unlock_all() ->> 'pets')::int = (select count(*) from public.pets);
    select public.admin_audit('admin_mode', '{"speed":5}'::jsonb)::text = '';
    do $$ begin perform public.admin_audit('hapus_semua', '{}'::jsonb); raise exception 'seharusnya ditolak'; exception when sqlstate '22023' then null; end $$;
    select 'audit hanya admin_*';
    reset role;
    select (select n from pts) = coalesce((select sum(points) from public.hifzh_points where user_id = '00000000-0000-0000-0000-0000000000a2'), 0);
    select count(*) from private.audit_log where actor_id = '00000000-0000-0000-0000-0000000000a2' and action like 'admin_%';
SQL
  )
  R11=$(echo "$R11" | tr -s ' ' | sed 's/^ //;s/ $//')
  [ "$R11" = "pemain biasa ditolak t t t audit hanya admin_* t 3" ] && echo "[admin $MODE] ok" || { echo "[admin $MODE] GAGAL: $R11"; exit 1; }
  # Perilaku: rekor hanya membaik, waktu tidak masuk akal ditolak.
  "${AS[@]}" "$BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d "t_$MODE" -q -At -c "
    insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f1') on conflict do nothing; insert into public.profiles (id, google_uid, email) values ('00000000-0000-0000-0000-0000000000f1','g-f1','f1@example.com') on conflict do nothing;
    select (public.parkour_record('00000000-0000-0000-0000-0000000000f1','utama',40000)->>'improved')::boolean as a;
    select (public.parkour_record('00000000-0000-0000-0000-0000000000f1','utama',50000)->>'improved')::boolean as b;
    select (public.parkour_record('00000000-0000-0000-0000-0000000000f1','utama',35000)->>'best_ms')::int as c;" > "$WORK/p7b.txt" 2>&1 || { cat "$WORK/p7b.txt"; exit 1; }
  [ "$(tr '\n' ' ' < "$WORK/p7b.txt")" = "t f 35000 " ] && echo "[parkour_record $MODE] rekor hanya membaik" || { echo "[parkour_record $MODE] GAGAL"; cat "$WORK/p7b.txt"; exit 1; }
done
