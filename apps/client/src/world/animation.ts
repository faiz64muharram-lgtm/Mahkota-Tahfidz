// Animasi yang tampak untuk sebuah keadaan. Dipakai renderer dan server.
import type { Anim } from '../character/pose.ts';
import { inWater } from './pool.ts';
import type { Sim } from './actions.ts';
import type { PlayerState } from './physics.ts';

export function animationOf(p: PlayerState & { activity?: Sim['activity'] }): Anim {
  if (p.activity) return p.activity.kind === 'emote' ? p.activity.id : 'sit';
  // Di air kolam: berenang saat bergerak, mengapung saat diam.
  if (inWater(p.x, p.y, p.z)) return p.speed > 0.25 ? 'swim' : 'tread';
  if (!p.grounded) return 'jump';
  if (p.speed > 3.6) return 'run';
  return p.speed > 0.25 ? 'walk' : 'idle';
}
