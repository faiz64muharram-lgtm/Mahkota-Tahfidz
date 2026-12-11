-- HIFZH WORLD 004: katalog dasar. Aman dijalankan ulang.
-- Tidak ada teks Al-Qur'an di sini; bank soal diimpor dari sumber resmi pada Phase 6.
insert into public.item_catalog (id, gender, slot, label) values
  ('koko_putih',    'ikhwan', 'top',      'Baju Koko Putih'),
  ('koko_hitam',    'ikhwan', 'top',      'Koko Hitam'),
  ('koko_modern',   'ikhwan', 'top',      'Koko Modern'),
  ('kemeja_muslim', 'ikhwan', 'top',      'Kemeja Muslim'),
  ('celana_panjang','ikhwan', 'bottom',   'Celana Panjang'),
  ('sarung',        'ikhwan', 'bottom',   'Sarung'),
  ('peci',          'ikhwan', 'head',     'Peci'),
  ('songkok',       'ikhwan', 'head',     'Songkok'),
  ('sandal',        'ikhwan', 'footwear', 'Sandal'),
  ('gamis',         'akhwat', 'dress',    'Gamis'),
  ('gamis_modern',  'akhwat', 'dress',    'Gamis Modern'),
  ('abaya',         'akhwat', 'dress',    'Abaya'),
  ('khimar',        'akhwat', 'head',     'Khimar'),
  ('hijab_panjang', 'akhwat', 'head',     'Hijab Panjang'),
  ('jilbab_syari',  'akhwat', 'head',     'Jilbab Syar''i'),
  ('tas_santri',    null,     'bag',      'Tas Santri')
on conflict (id) do nothing;
