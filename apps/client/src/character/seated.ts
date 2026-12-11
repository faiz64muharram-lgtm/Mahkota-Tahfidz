// Pangkuan untuk pose duduk bersila. Menggantikan kaki saat duduk, karena rig belum punya lutut.
import { ellipsoid } from '../studio/geometry.ts';
import { shade, type Part } from './buildCharacter.ts';
import { findItem, type Customization, type Slot } from './catalog.ts';

/** Tinggi pinggul pada pose berdiri yang dipindahkan ke atas alas duduk. */
export const SEATED_DROP = 0.8;

/** Bagian dengan y = 0 pada permukaan alas duduk. */
export function buildSeatedLap(c: Customization): Part[] {
  const slot: Slot = c.gender === 'akhwat' ? 'dress' : 'bottom';
  const color = c.colors[slot] ?? findItem(c.outfit[slot]!)!.color;
  const part = (name: string, y: number, z: number, rx: number, ry: number, rz: number, tint: string): Part =>
    ({ name, node: 'root', surface: 'cloth', color: tint, slot, mesh: ellipsoid([0, y, z], [rx, ry, rz], 36) });
  return [
    part('lap', 0.085, 0.08, 0.28, 0.095, 0.23, color),
    ...[-1, 1].map((s): Part => ({
      name: 'knee', node: 'root', surface: 'cloth', color: shade(color, -0.07), slot,
      mesh: ellipsoid([s * 0.17, 0.075, 0.13], [0.16, 0.08, 0.15], 24),
    })),
  ];
}
