// Model pet procedural (hewan kecil pendamping). Data murni; tidak ada mata pada hewan ini (aturan desain game).
import { ellipsoid, tube, type Mesh } from '../studio/geometry.ts';
import type { Surface } from './buildCharacter.ts';

export interface PetPart { name: string; surface: Surface; color: string; mesh: Mesh; }
export const PET_IDS = ['kucing', 'merpati', 'kelinci', 'domba'] as const;
export type PetId = (typeof PET_IDS)[number];
export const isPetId = (v: unknown): v is PetId => typeof v === 'string' && (PET_IDS as readonly string[]).includes(v);

const legs = (color: string, x: number, zs: number[], height: number, r: number): PetPart[] =>
  zs.flatMap((z) => [-1, 1].map((s): PetPart => ({ name: 'leg', surface: 'cloth', color, mesh: tube([[s * x, height, z, r], [s * x, 0.01, z + 0.01, r * 0.8]], 8) })));

const BUILDERS: Record<PetId, () => PetPart[]> = {
  kucing: () => [
    { name: 'body', surface: 'cloth', color: '#c98a4b', mesh: ellipsoid([0, 0.2, 0], [0.09, 0.1, 0.18], 20) },
    { name: 'chest', surface: 'cloth', color: '#f1e6d2', mesh: ellipsoid([0, 0.17, 0.1], [0.07, 0.07, 0.09], 16) },
    { name: 'head', surface: 'cloth', color: '#c98a4b', mesh: ellipsoid([0, 0.31, 0.2], [0.08, 0.075, 0.075], 20) },
    { name: 'snout', surface: 'cloth', color: '#f1e6d2', mesh: ellipsoid([0, 0.295, 0.265], [0.04, 0.03, 0.025], 12) },
    { name: 'nose', surface: 'gloss', color: '#d98c8c', mesh: ellipsoid([0, 0.308, 0.288], [0.011, 0.008, 0.007], 8) },
    ...[-1, 1].map((s): PetPart => ({ name: 'ear', surface: 'cloth', color: '#a96f38', mesh: ellipsoid([s * 0.05, 0.38, 0.19], [0.024, 0.04, 0.014], 10) })),
    { name: 'tail', surface: 'cloth', color: '#a96f38', mesh: tube([[0, 0.22, -0.16, 0.022], [0, 0.3, -0.27, 0.02], [0, 0.45, -0.28, 0.017]], 8) },
    ...legs('#b57a40', 0.05, [0.1, -0.1], 0.12, 0.024),
  ],
  merpati: () => [
    { name: 'body', surface: 'cloth', color: '#e8e6e0', mesh: ellipsoid([0, 0.17, 0], [0.07, 0.075, 0.12], 18) },
    { name: 'neck', surface: 'cloth', color: '#d6d4cf', mesh: ellipsoid([0, 0.24, 0.08], [0.04, 0.05, 0.04], 12) },
    { name: 'head', surface: 'cloth', color: '#e8e6e0', mesh: ellipsoid([0, 0.29, 0.11], [0.035, 0.035, 0.038], 14) },
    { name: 'beak', surface: 'gloss', color: '#e0b25a', mesh: ellipsoid([0, 0.285, 0.15], [0.009, 0.009, 0.02], 8) },
    ...[-1, 1].map((s): PetPart => ({ name: 'wing', surface: 'cloth', color: '#c9c7c0', mesh: ellipsoid([s * 0.07, 0.18, -0.02], [0.016, 0.055, 0.1], 12) })),
    { name: 'tail', surface: 'cloth', color: '#c9c7c0', mesh: ellipsoid([0, 0.15, -0.16], [0.045, 0.012, 0.07], 12) },
    ...[-1, 1].map((s): PetPart => ({ name: 'leg', surface: 'cloth', color: '#d98c8c', mesh: tube([[s * 0.025, 0.1, 0.01, 0.006], [s * 0.025, 0.005, 0.02, 0.006]], 6) })),
  ],
  kelinci: () => [
    { name: 'body', surface: 'cloth', color: '#f3efe8', mesh: ellipsoid([0, 0.14, 0], [0.08, 0.09, 0.14], 20) },
    { name: 'head', surface: 'cloth', color: '#f3efe8', mesh: ellipsoid([0, 0.24, 0.14], [0.06, 0.06, 0.065], 18) },
    { name: 'nose', surface: 'gloss', color: '#e3a6a6', mesh: ellipsoid([0, 0.235, 0.2], [0.01, 0.008, 0.006], 8) },
    ...[-1, 1].map((s): PetPart => ({ name: 'ear', surface: 'cloth', color: '#ead9d6', mesh: tube([[s * 0.03, 0.28, 0.12, 0.02], [s * 0.04, 0.38, 0.1, 0.022], [s * 0.045, 0.47, 0.08, 0.014]], 8) })),
    { name: 'tail', surface: 'cloth', color: '#ffffff', mesh: ellipsoid([0, 0.16, -0.14], [0.04, 0.04, 0.04], 10) },
    ...legs('#e8e2d8', 0.05, [0.08, -0.09], 0.09, 0.024),
  ],
  domba: () => [
    ...([[0, 0.22, 0], [0.05, 0.25, 0.08], [-0.05, 0.25, 0.08], [0.05, 0.25, -0.08], [-0.05, 0.25, -0.08], [0, 0.29, 0]] as const).map(([x, y, z]): PetPart =>
      ({ name: 'wool', surface: 'cloth', color: '#f2ecdc', mesh: ellipsoid([x, y, z], [0.1, 0.1, 0.1], 14) })),
    { name: 'head', surface: 'cloth', color: '#3a3330', mesh: ellipsoid([0, 0.27, 0.19], [0.058, 0.066, 0.07], 16) },
    { name: 'nose', surface: 'gloss', color: '#d9a0a0', mesh: ellipsoid([0, 0.255, 0.255], [0.014, 0.01, 0.008], 8) },
    ...[-1, 1].map((s): PetPart => ({ name: 'ear', surface: 'cloth', color: '#3a3330', mesh: ellipsoid([s * 0.075, 0.295, 0.175], [0.03, 0.012, 0.018], 10) })),
    ...legs('#3a3330', 0.06, [0.09, -0.09], 0.13, 0.02),
  ],
};
export const buildPet = (id: PetId): PetPart[] => BUILDERS[id]();
