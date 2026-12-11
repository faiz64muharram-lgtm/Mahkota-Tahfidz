const MESSAGES: Record<string, string> = {
  username_invalid: 'Nama 3–20 karakter, diawali dan diakhiri huruf/angka; di tengah boleh spasi, titik, _ atau -.',
  username_taken: 'Username sudah dipakai pemain lain.',
  username_reserved: 'Nama tersebut dicadangkan.',
  juz_invalid: 'Pilih minimal satu juz (28, 29, atau 30).',
  solo_rate: 'Terlalu banyak sesi main sendiri dalam satu jam. Coba lagi nanti.',
  bank_insufficient: 'Bank soal untuk juz itu belum cukup. Jalankan importer soal dulu.',
  solo_order: 'Urutan jawaban tidak sesuai. Mulai sesi baru.',
  solo_missing: 'Sesi tidak ditemukan. Mulai sesi baru.',
  google_identity_required: 'Hanya akun Google yang bisa bermain.',
  not_authenticated: 'Sesi berakhir. Silakan login kembali.',
  account_changed: 'Akun berubah di tab lain. Muat ulang halaman sebelum menyimpan.',
  save_not_verified: 'Data di database belum sama dengan pilihanmu. Coba simpan lagi.',
  item_not_allowed: 'Ada item yang tidak tersedia untuk karakter ini.',
  outfit_incomplete: 'Pakaian belum lengkap.',
  outfit_invalid: 'Data pakaian tidak valid.',
  color_invalid: 'Warna tidak valid.',
  profile_missing: 'Profil belum dibuat. Muat ulang halaman.',
};

export function toUserMessage(error: unknown): string {
  const raw = error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
  for (const [code, text] of Object.entries(MESSAGES)) if (raw.includes(code)) return text;
  if (/schema cache|does not exist|PGRST20[25]/i.test(raw)) {
    return 'Database belum lengkap. Jalankan semua migration SQL (docs/SETUP_SUPABASE.md).';
  }
  if (/permission denied/i.test(raw)) {
    return 'Akses database ditolak. Pastikan migration 003 sudah dijalankan.';
  }
  if (/fetch|network/i.test(raw)) return 'Tidak dapat menghubungi server. Periksa koneksi internet.';
  return `Terjadi kesalahan: ${raw}`;
}
