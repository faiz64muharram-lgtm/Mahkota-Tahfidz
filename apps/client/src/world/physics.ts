// Gerak karakter dan tabrakan. Fungsi murni; kelak bisa dipakai server untuk memvalidasi gerak.
import { BOUNDS, COLLIDERS, SPAWN, type Collider } from './map.ts';
import { inPool, inWater, POOL_FLOOR, WATER_SPEED } from './pool.ts';
import { inSecretHole, inSecretRoomXZ, SECRET_FLOOR, SECRET_LEVEL } from './secret.ts';
import { FLY_MAX_Y, FLY_SPEED, NO_ADMIN, type AdminMode } from './adminMode.ts';

export const RADIUS = 0.32;
export const WALK_SPEED = 2.6;
export const RUN_SPEED = 5.4;
export const JUMP_SPEED = 5.2;
export const GRAVITY = 15;
/** Tinggi karakter, dipakai untuk lewat di bawah benda yang melayang (lantai atas). */
export const HEAD = 1.7;
/** Tinggi pijakan yang bisa dinaiki tanpa melompat. */
export const STEP_HEIGHT = 0.55;
const SUBSTEP = 1 / 60;

export interface PlayerState {
  x: number; y: number; z: number; vy: number; yaw: number;
  grounded: boolean;
  /** Kecepatan mendatar nyata (m/dtk), untuk memilih animasi. */
  speed: number;
  /** Jarak tempuh di darat, untuk irama langkah. */
  distance: number;
}
/** moveX: kanan (+), moveY: maju (+), relatif terhadap arah kamera. */
export interface Input { moveX: number; moveY: number; run: boolean; jump: boolean; /** Naik (+1) / turun (-1) saat terbang (mode admin). */ fly?: number; }

export const spawnState = (): PlayerState => ({ x: SPAWN.x, y: 0, z: SPAWN.z, vy: 0, yaw: SPAWN.yaw, grounded: true, speed: 0, distance: 0 });

/** Vektor dorong keluar bila lingkaran pemain menembus collider, atau null. */
function pushOut(c: Collider, x: number, z: number): [number, number] | null {
  if (c.kind === 'circle') {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), min = c.r + RADIUS;
    if (d >= min) return null;
    return d < 1e-6 ? [min, 0] : [(dx / d) * (min - d), (dz / d) * (min - d)];
  }
  const nx = Math.max(c.x - c.hx, Math.min(c.x + c.hx, x)), nz = Math.max(c.z - c.hz, Math.min(c.z + c.hz, z));
  const dx = x - nx, dz = z - nz, d = Math.hypot(dx, dz);
  if (d >= RADIUS) return null;
  if (d > 1e-6) return [(dx / d) * (RADIUS - d), (dz / d) * (RADIUS - d)];
  // Pusat berada di dalam kotak: keluar lewat sisi terdekat.
  const outX = c.hx - Math.abs(x - c.x) + RADIUS, outZ = c.hz - Math.abs(z - c.z) + RADIUS;
  return outX < outZ ? [x < c.x ? -outX : outX, 0] : [0, z < c.z ? -outZ : outZ];
}

/** Lantai dasar di (x, z): tanah, dasar kolam, atau lantai ruang rahasia di bawah kolam (lubang tangga atau pemain yang sudah di bawah). */
function baseFloor(x: number, z: number, y: number): number {
  if (inSecretHole(x, z) || (inSecretRoomXZ(x, z) && y < SECRET_LEVEL)) return SECRET_FLOOR;
  return inPool(x, z) ? POOL_FLOOR : 0;
}

/** Tinggi lantai di bawah pemain yang bisa dipijak dari ketinggian y. */
function floorAt(x: number, z: number, y: number): number {
  let floor = baseFloor(x, z, y);
  for (const c of COLLIDERS) if (c.top <= y + STEP_HEIGHT && c.top > floor && !(c.kind === 'box' && c.noStand) && pushOut(c, x, z)) floor = c.top;
  return floor;
}

function substep(s: PlayerState, input: Input, cameraYaw: number, dt: number, mode: AdminMode): PlayerState {
  let { x, y, z, vy, yaw, grounded } = s;
  const length = Math.hypot(input.moveX, input.moveY);
  const amount = Math.min(1, length);
  const velocity = amount * (input.run ? RUN_SPEED : WALK_SPEED) * (mode.fly || !inWater(x, y, z) ? 1 : WATER_SPEED) * mode.speed;
  if (length > 0.001) {
    const mx = input.moveX / length, my = input.moveY / length;
    const fx = Math.sin(cameraYaw), fz = Math.cos(cameraYaw);
    // Kanan kamera = (-cos, sin).
    const dx = fx * my - fz * mx, dz = fz * my + fx * mx;
    x += dx * velocity * dt; z += dz * velocity * dt;
    const wanted = Math.atan2(dx, dz);
    const turn = Math.atan2(Math.sin(wanted - yaw), Math.cos(wanted - yaw));
    yaw += turn * Math.min(1, dt * 14);
  }
  if (input.jump && grounded) { vy = JUMP_SPEED; grounded = false; }

  // Dua putaran agar sudut antara dua benda tetap stabil.
  if (!mode.noclip) for (let pass = 0; pass < 2; pass++) for (const c of COLLIDERS) {
    if (c.top <= y + (grounded ? STEP_HEIGHT : 0.05)) continue; // bisa dipijak atau sudah di atasnya
    if (c.kind === 'box' && c.bottom !== undefined && y + HEAD <= c.bottom) continue; // lewat di bawahnya
    const push = pushOut(c, x, z);
    if (push) { x += push[0]; z += push[1]; }
  }
  x = Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x));
  z = Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, z));

  const floor = mode.noclip ? baseFloor(x, z, y) : floorAt(x, z, y);
  if (mode.fly) {
    // Terbang: tanpa gravitasi; spasi naik, C turun.
    vy = (input.fly ?? 0) * FLY_SPEED;
    y = Math.max(floor, Math.min(FLY_MAX_Y, y + vy * dt));
    grounded = y <= floor + 1e-6;
  } else if (grounded && floor >= y - STEP_HEIGHT) { y = floor; vy = 0; }
  else {
    vy -= GRAVITY * dt;
    y += vy * dt;
    grounded = false;
    if (vy <= 0 && y <= floor) { y = floor; vy = 0; grounded = true; }
  }

  const moved = Math.hypot(x - s.x, z - s.z);
  return { x, y, z, vy, yaw, grounded, speed: moved / dt, distance: s.distance + (grounded ? moved : 0) };
}

/** dt besar dipecah agar tidak menembus tembok; dibatasi agar tab yang lama tertidur tidak melompat jauh. */
export function step(state: PlayerState, input: Input, cameraYaw: number, dt: number, mode: AdminMode = NO_ADMIN): PlayerState {
  let left = Math.max(0, Math.min(0.25, dt)), s = state;
  let jump = input.jump;
  while (left > 1e-6) {
    const part = Math.min(SUBSTEP / Math.max(1, Math.ceil(mode.speed / 1.5)), left); // makin cepat, makin kecil langkahnya (anti tembus dinding)
    s = substep(s, { ...input, jump }, cameraYaw, part, mode);
    jump = false;
    left -= part;
  }
  return s;
}
