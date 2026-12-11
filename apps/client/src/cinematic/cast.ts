// Semua tokoh cinematic dibuat dengan buildCharacter yang sama dengan avatar pemain
// (termasuk aturan wajib: tanpa mata). Jangan membuat tokoh lewat jalur lain.
import { buildCharacter, type Part } from '../character/buildCharacter.ts';
import { normalizeCustomization, type Customization } from '../character/catalog.ts';
import type { Who } from './timeline.ts';

export const FATHER: Customization = normalizeCustomization('ikhwan',
  { top: 'kemeja_muslim', bottom: 'celana_panjang', head: 'songkok' }, { top: '#6b4a32', bottom: '#23252b' });
export const MOTHER: Customization = normalizeCustomization('akhwat',
  { dress: 'abaya', head: 'jilbab_syari' }, { dress: '#333a4a', head: '#7a2e35' });

export function buildCast(player: Customization): Record<Who, { look: Customization; parts: Part[] }> {
  const make = (look: Customization) => ({ look, parts: buildCharacter(look) });
  return { ayah: make(FATHER), ibu: make(MOTHER), santri: make(player) };
}
