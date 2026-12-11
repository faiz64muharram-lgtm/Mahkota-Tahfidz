// Aturan nama tampilan (sama dengan database): 3-20 karakter, huruf/angka di awal dan akhir,
// di tengah boleh spasi, titik, garis bawah, atau strip. Tidak harus berawalan "santri_".
export const USERNAME_PATTERN = '[A-Za-z0-9][A-Za-z0-9 _.\\-]{1,18}[A-Za-z0-9]';
const RE = new RegExp(`^${USERNAME_PATTERN}$`);
export const isValidUsername = (name: string): boolean => RE.test(name) && !name.includes('  ');
