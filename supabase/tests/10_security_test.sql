\set ON_ERROR_STOP on
\set QUIET on
create schema t;
create table t.n (n int);
insert into t.n values (0);

create function t.ok(cond boolean, name text) returns void language plpgsql security definer as $$
begin
  if cond is not true then raise exception 'FAIL: %', name; end if;
  update t.n set n = n + 1;
end $$;
-- Pernyataan harus gagal dengan pesan yang cocok (dijalankan dengan role pemanggil).
create function t.denied(q text, pattern text, name text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlerrm !~ pattern then raise exception 'FAIL: % (pesan: %)', name, sqlerrm; end if;
    perform t.ok(true, name); return;
  end;
  raise exception 'FAIL: % (seharusnya ditolak)', name;
end $$;
-- Jumlah baris terdampak (dijalankan dengan role pemanggil).
create function t.affected(q text) returns bigint language plpgsql as $$
declare c bigint; begin execute q; get diagnostics c = row_count; return c; end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','a@example.test'),
 ('00000000-0000-0000-0000-00000000000b','b@example.test'),
 ('00000000-0000-0000-0000-00000000000c','c@example.test'),
 ('00000000-0000-0000-0000-00000000000e','email-only@example.test');
insert into auth.identities values
 ('00000000-0000-0000-0000-00000000000a','google','g-a'),
 ('00000000-0000-0000-0000-00000000000b','google','g-b'),
 ('00000000-0000-0000-0000-00000000000c','google','g-c'),
 ('00000000-0000-0000-0000-00000000000e','email','e-e');

-- anon tidak bisa apa-apa
set role anon;
select t.denied('select * from public.profiles', 'permission denied', 'anon: profiles');
select t.denied('select * from public.item_catalog', 'permission denied', 'anon: katalog');
select t.denied('select public.ensure_profile()', 'permission denied', 'anon: ensure_profile');
select t.denied('select * from public.get_hifzh_leaderboard()', 'permission denied', 'anon: leaderboard');
reset role;

-- akun non-Google ditolak
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select t.denied('select public.ensure_profile()', 'google_identity_required', 'akun email ditolak');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((public.ensure_profile()).google_uid = 'g-b', 'profil B dibuat');
select t.ok((public.set_username('Budi_01')).username = 'Budi_01', 'username B');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((public.ensure_profile()).google_uid = 'g-c', 'profil C dibuat');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t.ok((public.ensure_profile()).google_uid = 'g-a', 'google uid dari identities');
select t.ok((public.ensure_profile()).google_uid = 'g-a', 'ensure_profile idempoten');
select t.ok((select count(*) from public.profiles) = 1, 'RLS: hanya profil sendiri');
select t.ok((select role from public.user_roles) = 'player', 'role default player');
select t.denied($q$select public.set_username('budi_01')$q$, 'username_taken', 'username unik tanpa beda kapital');
select t.denied($q$select public.set_username('Ad_min1')$q$, 'username_reserved', 'nama admin dicadangkan');
select t.denied($q$select public.set_username('a  b')$q$, 'username_invalid', 'format username');
select t.ok((public.set_username('Ahmad')).username = 'Ahmad', 'username A');

-- manipulasi langsung ditolak
select t.denied($q$update public.user_roles set role='super_admin'$q$, 'permission denied', 'ubah role');
select t.denied($q$update public.profiles set google_uid='x'$q$, 'permission denied', 'ubah profil');
select t.denied($q$update public.player_statistics set xp=999999$q$, 'permission denied', 'ubah XP');
select t.denied($q$insert into public.hifzh_points(user_id,match_id,points) values (auth.uid(),gen_random_uuid(),30)$q$, 'permission denied', 'tambah poin');
select t.denied($q$insert into public.matches(arena_number) values (1)$q$, 'permission denied', 'buat match');
select t.denied($q$update public.match_participants set result='win'$q$, 'permission denied', 'ubah hasil match');
select t.denied($q$insert into public.player_inventory values (auth.uid(),'peci')$q$, 'permission denied', 'tambah inventory');
select t.denied($q$insert into public.parkour_records(user_id,course_id,time_ms,run_id) values (auth.uid(),'x',1,gen_random_uuid())$q$, 'permission denied', 'rekor palsu');
select t.denied($q$truncate public.hifzh_points$q$, 'permission denied', 'truncate');
select t.denied('select * from private.question_bank', 'permission denied', 'bank soal tertutup');
select t.denied('select * from private.question_history', 'permission denied', 'riwayat soal tertutup');
select t.denied($q$select public.set_user_role('00000000-0000-0000-0000-00000000000b','admin')$q$, 'forbidden', 'player tidak bisa set role');

-- karakter
select public.save_character('ikhwan', '{"top":"koko_putih","bottom":"sarung","head":"peci"}', '{"top":"#ffffff"}');
select t.ok((select gender from public.characters) = 'ikhwan', 'karakter tersimpan');
select t.denied($q$select public.save_character('ikhwan','{"top":"koko_putih","bottom":"sarung","head":"khimar"}')$q$, 'item_not_allowed', 'item beda gender');
select t.denied($q$select public.save_character('ikhwan','{"top":"sarung","bottom":"sarung"}')$q$, 'item_not_allowed', 'item salah slot');
select t.denied($q$select public.save_character('akhwat','{"dress":"gamis"}')$q$, 'outfit_incomplete', 'akhwat wajib penutup kepala');
select t.denied($q$select public.save_character('akhwat','{"head":"khimar"}')$q$, 'outfit_incomplete', 'akhwat wajib gamis');
select t.denied($q$select public.save_character('ikhwan','{"top":"koko_putih"}')$q$, 'outfit_incomplete', 'ikhwan wajib bawahan');
select t.denied($q$select public.save_character('ikhwan','{"top":"koko_putih","bottom":"sarung"}','{"top":"red"}')$q$, 'color_invalid', 'warna invalid');
select t.denied($q$select public.save_character('ikhwan','[]')$q$, 'outfit_invalid', 'outfit bukan objek');
select public.save_character('akhwat', '{"dress":"abaya","head":"jilbab_syari","bag":"tas_santri"}');
select t.ok((select outfit->>'dress' from public.character_customizations) = 'abaya', 'karakter akhwat');

-- Phase 2: gagal simpan tidak mengubah data lama; tulis langsung ditolak; tiap akun terpisah
select t.denied($q$select public.save_character('ikhwan','{"top":"koko_putih","bottom":"sarung"}','{"top":"x"}')$q$, 'color_invalid', 'simpan gagal ditolak');
select t.ok((select gender from public.characters) = 'akhwat' and (select outfit->>'dress' from public.character_customizations) = 'abaya', 'data lama utuh setelah gagal');
select t.denied($q$insert into public.characters(user_id,gender) values (auth.uid(),'ikhwan')$q$, 'permission denied', 'insert karakter langsung');
select t.denied($q$update public.characters set gender='ikhwan'$q$, 'permission denied', 'update karakter langsung');
select t.denied($q$update public.character_customizations set outfit='{}'$q$, 'permission denied', 'update outfit langsung');
select t.denied($q$delete from public.character_customizations$q$, 'permission denied', 'hapus outfit langsung');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((select count(*) from public.characters) = 0, 'B belum punya karakter dan tidak melihat milik A');
select t.ok((select count(*) from public.character_customizations where user_id = '00000000-0000-0000-0000-00000000000a') = 0, 'B tidak bisa membaca outfit A');
select public.save_character('ikhwan', '{"top":"koko_modern","bottom":"celana_panjang"}', '{"top":"#112233"}');
select t.ok((select count(*) from public.characters) = 1 and (select gender from public.characters) = 'ikhwan', 'karakter B terpisah');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t.ok((select outfit->>'dress' from public.character_customizations) = 'abaya', 'karakter A tidak berubah oleh B');
select t.ok((select confirmed_at from public.characters) is not null, 'status selesai tercatat');

-- Phase 3: status cinematic
select t.ok((select cinematic_seen_at from public.characters) is null, 'cinematic awalnya belum ditonton');
select t.denied($q$update public.characters set cinematic_seen_at=now()$q$, 'permission denied', 'status cinematic tidak bisa ditulis langsung');
select public.mark_cinematic_seen();
select t.ok((select cinematic_seen_at from public.characters) is not null, 'status cinematic tersimpan');
create temp table seen_a as select cinematic_seen_at as at from public.characters;
select pg_sleep(0.02);
select public.mark_cinematic_seen();
select t.ok((select cinematic_seen_at from public.characters) = (select at from seen_a), 'mark_cinematic_seen idempoten');
select public.save_character('akhwat', '{"dress":"abaya","head":"jilbab_syari","bag":"tas_santri"}');
select t.ok((select cinematic_seen_at from public.characters) = (select at from seen_a), 'ubah karakter tidak mengulang cinematic');
drop table seen_a;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((select cinematic_seen_at from public.characters) is null, 'status cinematic A tidak menular ke B');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
reset role;
set role anon;
select t.denied('select public.mark_cinematic_seen()', 'permission denied', 'anon: mark_cinematic_seen');
reset role;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';

-- block & report
select t.ok(t.affected($q$insert into public.user_blocks(blocker_id,blocked_id) values (auth.uid(),'00000000-0000-0000-0000-00000000000b')$q$) = 1, 'block');
select t.denied($q$insert into public.user_blocks(blocker_id,blocked_id) values ('00000000-0000-0000-0000-00000000000b',auth.uid())$q$, 'row-level security', 'block atas nama orang lain');
select t.ok(t.affected($q$insert into public.player_reports(reporter_id,reported_id,reason) values (auth.uid(),'00000000-0000-0000-0000-00000000000b','cheating')$q$) = 1, 'report');
select t.denied($q$insert into public.player_reports(reporter_id,reported_id,reason,status) values (auth.uid(),'00000000-0000-0000-0000-00000000000b','cheating','dismissed')$q$, 'permission denied', 'isi status report');
select t.denied($q$insert into public.player_reports(reporter_id,reported_id,reason) values ('00000000-0000-0000-0000-00000000000b',auth.uid(),'cheating')$q$, 'row-level security', 'report atas nama orang lain');
reset role;

-- server (service_role) mencatat match
set role service_role;
insert into public.matches(id,arena_number,status) values ('10000000-0000-0000-0000-000000000001',1,'in_progress');
select t.denied($q$insert into public.matches(arena_number) values (1)$q$, 'one_active_match', 'satu match aktif per arena');
select t.denied($q$insert into public.matches(arena_number) values (16)$q$, 'arena_number', 'hanya 15 arena');
insert into public.match_participants(match_id,user_id,seat,display_name,result,points_awarded) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a',1,'Ahmad','win',30),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b',2,'Budi_01','loss',0);
select t.denied($q$insert into public.match_participants(match_id,user_id,seat,display_name) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c',3,'C')$q$, 'seat', 'tidak ada kursi ketiga');
select t.denied($q$update public.match_participants set points_awarded=30 where seat=2$q$, 'only_winner', 'kalah tidak dapat poin');
select t.denied($q$update public.match_participants set result=null, points_awarded=30 where seat=2$q$, 'only_winner', 'hasil kosong tidak dapat poin');
insert into public.hifzh_points(user_id,match_id,points) values ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001',30);
select t.denied($q$insert into public.hifzh_points(user_id,match_id,points) values ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001',30)$q$, 'unique', 'poin tidak bisa dobel');
select t.denied($q$insert into public.hifzh_points(user_id,match_id,points) values ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001',30)$q$, 'unique', 'lawan tidak ikut dapat poin');
select t.denied('delete from public.hifzh_points', 'permission denied', 'buku besar append-only');
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t.ok((select count(*) from public.match_participants) = 2, 'peserta melihat lawan');
select t.ok((select total_points from public.get_hifzh_leaderboard() where username='Ahmad') = 30, 'leaderboard');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) from public.matches) = 0, 'orang luar tidak melihat match');
select t.ok((select count(*) from public.match_participants) = 0, 'orang luar tidak melihat peserta');
select t.ok((select count(*) from public.hifzh_points) = 0, 'orang luar tidak melihat poin');
select t.ok((select count(*) from public.characters) = 0, 'orang luar tidak melihat karakter');
select t.ok((select count(*) from public.user_blocks) = 0, 'orang luar tidak melihat block');
reset role;

-- super admin
update public.user_roles set role='super_admin' where user_id='00000000-0000-0000-0000-00000000000c';
set role authenticated;
select public.set_user_role('00000000-0000-0000-0000-00000000000b','admin');
select t.denied($q$select public.set_user_role(auth.uid(),'player')$q$, 'cannot_change_own_role', 'tidak ubah role sendiri');
reset role;
select t.ok((select role from public.user_roles where user_id='00000000-0000-0000-0000-00000000000b')='admin', 'super admin set role');
select t.ok((select count(*) from private.audit_log where action='set_role')=1, 'audit tercatat');

select t.denied($q$insert into private.question_bank(juz,surah_number,surah_name,ayah_number,prompt_text,answer_text,source_name,source_version,source_ref) values (30,67,'x',1,'x','x','x','x','x')$q$, 'surah_matches_juz', 'surah harus sesuai juz');
select t.ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname in ('public','private') and c.relkind='r'), 'RLS aktif di semua tabel');

-- ===================== Phase 6: arena =====================
-- Data soal di bawah adalah TEKS UJI buatan, bukan ayat.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t.denied('select public.arena_pick_questions(array[auth.uid()])', 'permission denied', 'pemain: ambil soal beserta jawaban');
select t.denied('select * from public.arena_question_count()', 'permission denied', 'pemain: hitung soal');
select t.denied($q$select public.arena_start_match(gen_random_uuid(), 2::smallint, '[]', array[]::uuid[])$q$, 'permission denied', 'pemain: buat pertandingan');
select t.denied($q$select public.arena_finish_match(gen_random_uuid(), auth.uid(), false, '[]')$q$, 'permission denied', 'pemain: tentukan pemenang');
select t.denied('select public.arena_cancel_open_matches()', 'permission denied', 'pemain: batalkan pertandingan');
reset role;
set role anon;
select t.denied('select public.arena_pick_questions(array[]::uuid[])', 'permission denied', 'anon: ambil soal');
select t.denied('select public.get_my_match_history()', 'permission denied', 'anon: riwayat');
reset role;

set role service_role;
select t.ok(public.arena_cancel_open_matches() = 1, 'pertandingan terbuka dibatalkan saat server menyala');
select t.denied('select public.arena_pick_questions(array[]::uuid[])', 'bank_insufficient', 'bank kosong ditolak');
select t.denied('select * from private.question_bank', 'permission denied', 'server tidak membaca tabel soal langsung');
reset role;

insert into private.question_bank (juz, surah_number, surah_name, ayah_number, prompt_text, answer_text, answer_plain, source_name, source_version, source_ref)
select j, case j when 28 then 58 when 29 then 67 else 78 end, 'Surah Uji', n + 1, 'soal uji ' || j || '-' || n, 'jawaban uji ' || chr(96 + n), 'jawaban uji ' || chr(96 + n), 'uji', 'uji', 'uji'
  from unnest(array[28, 29, 30]) j, generate_series(1, 10) n;
-- Baris tanpa jawaban polos tidak boleh terpilih.
insert into private.question_bank (juz, surah_number, surah_name, ayah_number, prompt_text, answer_text, source_name, source_version, source_ref)
values (28, 59, 'Surah Uji', 2, 'tanpa jawaban polos', 'x', 'uji', 'uji', 'uji');

create temp table picked (round int, q jsonb);
grant all on picked to service_role;
set role service_role;
select t.ok((select sum(total) from public.arena_question_count()) = 30, 'hitungan hanya soal siap pakai');
insert into picked select 1, x from jsonb_array_elements(public.arena_pick_questions(array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b']::uuid[])) x;
select t.ok((select count(distinct q ->> 'id') from picked) = 5, 'lima soal berbeda');
select t.ok((select count(distinct q ->> 'juz') from picked) = 3, 'ketiga juz terwakili');
select t.ok((select bool_and(q ? 'answer_plain' and q ->> 'prompt' like 'soal uji%') from picked), 'bentuk soal untuk server');
select t.ok((select bool_and(jsonb_array_length(q -> 'distractors') = 3
    and not (q -> 'distractors') @> to_jsonb(q ->> 'answer')
    and (select count(distinct d) from jsonb_array_elements_text(q -> 'distractors') d) = 3) from picked), 'tiga pengecoh berbeda dan bukan jawabannya');
reset role;
select t.ok((select bool_and((select bool_and(exists (select 1 from private.question_bank b where b.juz = (q ->> 'juz')::smallint and b.answer_text = d)) from jsonb_array_elements_text(q -> 'distractors') d)) from picked), 'pengecoh berasal dari bank (satu juz)');
set role service_role;

select t.denied(format($q$select public.arena_start_match('20000000-0000-0000-0000-000000000001', 2::smallint,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","seat":1,"name":"A"},{"user_id":"00000000-0000-0000-0000-00000000000b","seat":2,"name":"B"}]', array_fill(%L::uuid, array[5]))$q$, (select q ->> 'id' from picked limit 1)),
  'unique', 'soal dobel dalam satu match ditolak');
select t.ok((select count(*) from public.matches where id = '20000000-0000-0000-0000-000000000001') = 0, 'gagal mulai tidak meninggalkan sisa');
select public.arena_start_match('20000000-0000-0000-0000-000000000001', 2::smallint,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","seat":1,"name":"A"},{"user_id":"00000000-0000-0000-0000-00000000000b","seat":2,"name":"Nama Tanding B"}]',
  array(select (q ->> 'id')::uuid from picked));
select t.denied($q$select public.arena_start_match(gen_random_uuid(), 2::smallint,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","seat":1,"name":"A"},{"user_id":"00000000-0000-0000-0000-00000000000b","seat":2,"name":"B"}]', array(select (q ->> 'id')::uuid from picked))$q$, 'one_active_match', 'arena sibuk');
insert into picked select 2, x from jsonb_array_elements(public.arena_pick_questions(array['00000000-0000-0000-0000-00000000000a']::uuid[])) x;
select t.ok((select count(*) from picked a join picked b on a.q ->> 'id' = b.q ->> 'id' where a.round = 1 and b.round = 2) = 0, 'soal yang baru dilihat dihindari');

-- hasil yang melanggar aturan ditolak seluruhnya
create temp table bad (name text, winner uuid, draw boolean, a text, b text);
insert into bad values
 ('yang kalah diberi poin', '00000000-0000-0000-0000-00000000000b', false, '"loss","points":30,"correct":3', '"win","points":30,"correct":4'),
 ('pemenang tanpa jawaban benar diberi poin', '00000000-0000-0000-0000-00000000000b', false, '"loss","points":0,"correct":0', '"win","points":30,"correct":0'),
 ('seri tetapi berpoin', null, true, '"draw","points":30,"correct":2', '"draw","points":0,"correct":2'),
 ('dua pemenang', '00000000-0000-0000-0000-00000000000b', false, '"win","points":30,"correct":3', '"win","points":30,"correct":4'),
 ('seri dengan pemenang', '00000000-0000-0000-0000-00000000000b', true, '"draw","points":0,"correct":2', '"draw","points":0,"correct":2');
select t.denied(format($q$select public.arena_finish_match('20000000-0000-0000-0000-000000000001', %L, %L,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","result":%s,"time_ms":1,"juz":[30]},{"user_id":"00000000-0000-0000-0000-00000000000b","result":%s,"time_ms":1,"juz":[30]}]')$q$,
  winner, draw, a, b), 'result_invalid', name) from bad;
select t.denied($q$select public.arena_finish_match('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', false,
  '[{"user_id":"00000000-0000-0000-0000-00000000000c","result":"win","points":30,"correct":5,"time_ms":1,"juz":[30]},{"user_id":"00000000-0000-0000-0000-00000000000a","result":"loss","points":0,"correct":1,"time_ms":1,"juz":[30]}]')$q$, 'not_a_participant', 'bukan peserta');
select t.ok((select count(*) from public.hifzh_points where match_id = '20000000-0000-0000-0000-000000000001') = 0
  and (select status from public.matches where id = '20000000-0000-0000-0000-000000000001') = 'in_progress', 'penolakan tidak menyisakan perubahan');

create temp table before_stats as select * from public.player_statistics;
select t.ok(public.arena_finish_match('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', false,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","result":"loss","points":0,"correct":2,"time_ms":30000,"juz":[28,30]},{"user_id":"00000000-0000-0000-0000-00000000000b","result":"win","points":30,"correct":4,"time_ms":41000,"juz":[28,29,30]}]'), 'hasil sah disimpan');
select t.ok(not public.arena_finish_match('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', false,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","result":"loss","points":0,"correct":2,"time_ms":30000,"juz":[]},{"user_id":"00000000-0000-0000-0000-00000000000b","result":"win","points":30,"correct":4,"time_ms":41000,"juz":[]}]'), 'penutupan kedua diabaikan');
select t.ok((select count(*) = 1 and sum(points) = 30 from public.hifzh_points where match_id = '20000000-0000-0000-0000-000000000001'), 'poin tepat sekali');
select t.ok((select s.matches_played - b.matches_played = 1 and s.matches_won - b.matches_won = 1 from public.player_statistics s join before_stats b using (user_id) where user_id = '00000000-0000-0000-0000-00000000000b'), 'statistik pemenang');
select t.ok((select s.matches_lost - b.matches_lost = 1 and s.matches_won = b.matches_won from public.player_statistics s join before_stats b using (user_id) where user_id = '00000000-0000-0000-0000-00000000000a'), 'statistik yang kalah');
select public.arena_start_match('20000000-0000-0000-0000-000000000002', 2::smallint,
  '[{"user_id":"00000000-0000-0000-0000-00000000000a","seat":1,"name":"A"},{"user_id":"00000000-0000-0000-0000-00000000000b","seat":2,"name":"B"}]',
  array(select (q ->> 'id')::uuid from picked where round = 2));
select t.ok(public.arena_cancel_match('20000000-0000-0000-0000-000000000002'), 'pertandingan dibatalkan');
select t.ok(not public.arena_cancel_match('20000000-0000-0000-0000-000000000001'), 'yang sudah selesai tidak bisa dibatalkan');
reset role;

update public.profiles set username = null where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((select total_points from public.get_hifzh_leaderboard() where username = 'Nama Tanding B') = 30, 'tanpa username tetap masuk papan peringkat');
select t.ok(public.get_my_hifzh_points() = 30, 'total poin sendiri');
select t.ok((select count(*) = 1 from public.get_my_match_history()), 'riwayat: hanya yang selesai, bukan yang dibatalkan');
select t.ok((select opponent_name = 'A' and result = 'win' and my_correct = 4 and opponent_correct = 2 and points = 30 and juz_played = '{28,29,30}'
  from public.get_my_match_history() where match_id = '20000000-0000-0000-0000-000000000001'), 'isi riwayat');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) from public.get_my_match_history()) = 0 and public.get_my_hifzh_points() = 0, 'orang luar: riwayat kosong');
reset role;

\pset tuples_only on
select 'LULUS: ' || n || ' pemeriksaan' from t.n;
