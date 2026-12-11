// Gerak pet yang mengikuti pemilik. Murni (tanpa WebGL) supaya bisa diuji; hanya tampilan, tidak memengaruhi permainan.
export interface PetState { x: number; z: number; yaw: number; bob: number; moving: boolean; }
/** Jarak diam di belakang-kanan pemilik, dan batas "tertinggal terlalu jauh" yang membuat pet langsung menyusul. */
export const PET_SIDE = 0.75, PET_BACK = 0.85, PET_LEASH = 8, PET_SPEED = 4.2;

export function petFollow(prev: PetState | undefined, owner: { x: number; z: number; yaw: number }, dt: number, time: number): PetState {
  // Titik tujuan: di belakang dan sedikit ke kanan pemilik (yaw 0 = menghadap +z).
  const sin = Math.sin(owner.yaw), cos = Math.cos(owner.yaw);
  const goal = { x: owner.x - sin * PET_BACK + cos * PET_SIDE, z: owner.z - cos * PET_BACK - sin * PET_SIDE };
  if (!prev || Math.hypot(prev.x - goal.x, prev.z - goal.z) > PET_LEASH) return { x: goal.x, z: goal.z, yaw: owner.yaw, bob: 0, moving: false };
  const dx = goal.x - prev.x, dz = goal.z - prev.z, d = Math.hypot(dx, dz);
  const stepLen = Math.min(d, PET_SPEED * dt * Math.min(2.5, 0.6 + d));
  const moving = d > 0.12;
  const x = prev.x + (d > 1e-6 ? (dx / d) * stepLen : 0), z = prev.z + (d > 1e-6 ? (dz / d) * stepLen : 0);
  const wanted = moving ? Math.atan2(dx, dz) : owner.yaw;
  const turn = Math.atan2(Math.sin(wanted - prev.yaw), Math.cos(wanted - prev.yaw));
  return { x, z, yaw: prev.yaw + turn * Math.min(1, dt * 10), bob: moving ? Math.abs(Math.sin(time * 14)) * 0.04 : 0, moving };
}
