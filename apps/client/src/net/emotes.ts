// Daftar emote. Dipakai roda emote, simulasi (durasi), dan server (validasi).
export const EMOTES = [
  { id: 'salam', label: 'Salam', duration: 2.6 },
  { id: 'wave', label: 'Melambai', duration: 2.8 },
  { id: 'sapa', label: 'Menyapa', duration: 2.6 },
  { id: 'hormat', label: 'Hormat', duration: 2.4 },
  { id: 'tepuk', label: 'Tepuk tangan', duration: 3 },
  { id: 'pikir', label: 'Berpikir', duration: 3.5 },
  { id: 'tawa', label: 'Tertawa', duration: 3 },
  { id: 'senang', label: 'Senang', duration: 3 },
  { id: 'sedih', label: 'Sedih', duration: 3.5 },
  { id: 'menang', label: 'Menang', duration: 3.5 },
] as const;
export type EmoteId = (typeof EMOTES)[number]['id'];
export const findEmote = (id: unknown) => EMOTES.find((e) => e.id === id);
