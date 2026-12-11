-- MAHKOTA TAHFIDZ 012: 4 lintasan parkour baru. HANYA MENAMBAH baris di parkour_courses; aman dijalankan ulang.
-- parkour_record(p_user, p_course, p_ms) sudah menerima id lintasan apa pun yang ada di tabel ini.
insert into public.parkour_courses (id, name, difficulty) values
  ('zigzag',    'Zig-Zag Taman',   'beginner'),
  ('titian',    'Titian Sempit',   'intermediate'),
  ('spiral',    'Menara Spiral',   'intermediate'),
  ('tantangan', 'Tantangan Akhir', 'advanced')
on conflict (id) do nothing;

-- Misi harian parkour berlaku untuk lintasan mana pun.
update public.quest_catalog set description = 'Selesaikan salah satu lintasan parkour sampai finish.' where id = 'daily_parkour';
