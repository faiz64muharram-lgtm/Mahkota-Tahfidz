// Kamera orang ketiga: berputar mengelilingi pemain dan mendekat bila terhalang bangunan.
import { inSecretRoom, inSecretRoomXZ } from './secret.ts';
import { CEILINGS, COLLIDERS } from './map.ts';

export interface Orbit { yaw: number; pitch: number; distance: number; }
export const PITCH_MIN = -0.05, PITCH_MAX = 1.15, DISTANCE_MIN = 2.4, DISTANCE_MAX = 10;
export const defaultOrbit = (): Orbit => ({ yaw: 0, pitch: 0.28, distance: 5.5 });

export function rotateOrbit(o: Orbit, dYaw: number, dPitch: number, zoom = 0): Orbit {
  return {
    yaw: o.yaw + dYaw,
    pitch: Math.max(PITCH_MIN, Math.min(PITCH_MAX, o.pitch + dPitch)),
    distance: Math.max(DISTANCE_MIN, Math.min(DISTANCE_MAX, o.distance + zoom)),
  };
}

/** Langit-langit: dari luar, kamera tak boleh masuk ke badan gedung; dari dalam gedung bertingkat, hanya sampai langit-langit lantai pemain. */
function ceilingBlocks(x: number, y: number, z: number, player: { x: number; y: number; z: number }): boolean {
  return CEILINGS.some((c) => {
    if (Math.abs(x - c.x) >= c.hx || Math.abs(z - c.z) >= c.hz) return false;
    const inside = c.levels !== undefined && Math.abs(player.x - c.x) < c.hx && Math.abs(player.z - c.z) < c.hz && player.y < c.y1;
    if (!inside) return y >= c.y0 && y <= c.y1;
    const level = Math.min(c.levels! - 1, Math.max(0, Math.floor((player.y + 0.1) / c.y0)));
    return y > (level + 1) * c.y0 - 0.15 && y <= c.y1 + 0.4;
  });
}

function blocked(x: number, y: number, z: number, player: { x: number; y: number; z: number }): boolean {
  if (ceilingBlocks(x, y, z, player)) return true;
  // Di ruang rahasia: kamera tetap di dalam ruangan (tidak tembus langit-langit ke kolam atau dinding ke tanah).
  if (inSecretRoom(player) && (y > -2.0 || !inSecretRoomXZ(x, z))) return true;
  return COLLIDERS.some((c) => {
    if (c.top < 1.2 || y > c.top) return false;
    // Batang pohon dan tiang tipis tidak mendorong kamera.
    if (c.kind === 'circle') return c.r >= 0.8 && Math.hypot(x - c.x, z - c.z) < c.r + 0.2;
    return !c.seeThrough && Math.abs(x - c.x) < c.hx + 0.2 && Math.abs(z - c.z) < c.hz + 0.2;
  });
}

export function cameraFor(o: Orbit, player: { x: number; y: number; z: number }): { eye: number[]; target: number[] } {
  const target = [player.x, player.y + 1.35, player.z];
  const dir = [-Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), -Math.cos(o.yaw) * Math.cos(o.pitch)];
  const at = (d: number) => target.map((v, i) => v + dir[i]! * d);
  let distance = o.distance;
  for (let d = 0.4; d <= o.distance; d += 0.2) {
    const p = at(d);
    if (blocked(p[0]!, p[1]!, p[2]!, player)) { distance = Math.max(0.6, d - 0.3); break; }
  }
  const eye = at(distance);
  eye[1] = Math.max(player.y < -1 ? player.y + 0.35 : 0.35, eye[1]!);
  return { eye, target };
}
