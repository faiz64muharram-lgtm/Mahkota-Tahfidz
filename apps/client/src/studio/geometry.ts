// Pembentuk mesh halus (tanpa dependensi). Satuan meter, +y atas, +z depan.
export interface Mesh { positions: number[]; indices: number[]; }
export type Vec3 = [number, number, number];
/** [y, radiusX, radiusZ, pusatZ?] */
export type Ring = [number, number, number, number?];

function grid(rows: number, cols: number, point: (r: number, c: number) => Vec3): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) positions.push(...point(r, c));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * cols + c, b = r * cols + ((c + 1) % cols), d = a + cols, e = b + cols;
    indices.push(a, b, d, b, e, d);
  }
  return { positions, indices };
}

const catmull = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

function smooth(points: number[][], steps: number): number[][] {
  const out: number[][] = [];
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!;
  for (let i = 0; i < points.length - 1; i++) for (let s = 0; s < steps; s++) {
    out.push(at(i).map((_, k) => catmull(at(i - 1)[k]!, at(i)[k]!, at(i + 1)[k]!, at(i + 2)[k]!, s / steps)));
  }
  out.push(at(points.length - 1));
  return out;
}

const power = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

/** Permukaan dari tumpukan penampang superellipse. exp=2 elips, >2 makin kotak. wave = lipatan kain di bawah. */
export function loft(rings: Ring[], opt: { exp?: number; wave?: number; seg?: number; steps?: number } = {}): Mesh {
  const { exp = 2, wave = 0, seg = 56, steps = 6 } = opt;
  const path = smooth(rings.map((r) => [r[0], r[1], r[2], r[3] ?? 0]), steps);
  return grid(path.length - 1, seg, (r, c) => {
    const [y, rx, rz, cz] = path[r] as [number, number, number, number];
    const a = (c / seg) * Math.PI * 2;
    // Lipatan memakai y absolut agar lis yang menempel selalu sefase dengan kainnya.
    const fold = 1 + wave * Math.sin(a * 14) * Math.min(1, Math.max(0, (1.1 - y) / 1.0)) ** 1.5;
    return [Math.max(0, rx) * power(Math.sin(a), 2 / exp) * fold, y,
      cz + Math.max(0, rz) * power(Math.cos(a), 2 / exp) * fold];
  });
}

export function ellipsoid(center: Vec3, radius: Vec3, seg = 32, from = 0, to = Math.PI): Mesh {
  const rows = Math.max(6, Math.round(seg / 2));
  return grid(rows, seg, (r, c) => {
    const v = from + ((to - from) * r) / rows, a = (c / seg) * Math.PI * 2;
    return [center[0] + radius[0] * Math.sin(v) * Math.sin(a), center[1] + radius[1] * Math.cos(v),
      center[2] + radius[2] * Math.sin(v) * Math.cos(a)];
  });
}

/** Tabung mengikuti jalur; titik = [x, y, z, radius]. Ujung ditutup membulat. */
export function tube(points: [number, number, number, number][], seg = 16, capped = true): Mesh {
  const path = smooth(points, 8) as [number, number, number, number][];
  if (capped) {
    const end = (p: number[]) => [p[0]!, p[1]!, p[2]!, 0] as [number, number, number, number];
    path.unshift(end(path[0]!));
    path.push(end(path[path.length - 1]!));
  }
  const sub = (a: number[], b: number[]): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  const cross = (a: Vec3, b: Vec3): Vec3 =>
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  let side: Vec3 = [1, 0, 0];
  const frames = path.map((_, i) => {
    let a = Math.max(0, i - 1), b = Math.min(path.length - 1, i + 1);
    while (b < path.length - 1 && Math.hypot(...sub(path[b]!, path[a]!)) < 1e-6) b++;
    while (a > 0 && Math.hypot(...sub(path[b]!, path[a]!)) < 1e-6) a--;
    const t = norm(sub(path[b]!, path[a]!));
    let u = cross(t, cross(side, t));
    if (Math.hypot(...u) < 1e-4) u = cross(t, [0, 0, 1]);
    u = norm(u);
    side = u; // dibawa ke titik berikut agar tidak terpuntir
    return { u, v: cross(t, u) };
  });
  return grid(path.length - 1, seg, (r, c) => {
    const p = path[r]!, { u, v } = frames[r]!, a = (c / seg) * Math.PI * 2;
    const k = Math.max(0, p[3]);
    return [0, 1, 2].map((i) => p[i]! + k * (u[i]! * Math.cos(a) + v[i]! * Math.sin(a))) as Vec3;
  });
}

export function parametric(rows: number, cols: number, point: (u: number, v: number) => Vec3): Mesh {
  return grid(rows, cols, (r, c) => point(r / rows, c / cols));
}

export function vertexNormals({ positions: p, indices }: Mesh): number[] {
  const n = new Array<number>(p.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const o of [a, b, c]) for (let k = 0; k < 3; k++) n[o + k]! += f[k]!;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i]! /= l; n[i + 1]! /= l; n[i + 2]! /= l;
  }
  return n;
}

/** Memutar mesh pada sumbu x di sekitar titik (y, z). */
export function tiltX(mesh: Mesh, angle: number, y: number, z: number): Mesh {
  const p = [...mesh.positions], c = Math.cos(angle), s = Math.sin(angle);
  for (let i = 0; i < p.length; i += 3) {
    const dy = p[i + 1]! - y, dz = p[i + 2]! - z;
    p[i + 1] = y + dy * c - dz * s;
    p[i + 2] = z + dy * s + dz * c;
  }
  return { positions: p, indices: mesh.indices };
}

/** Menggeser mesh. */
export function move(mesh: Mesh, x: number, y: number, z: number): Mesh {
  const offset = [x, y, z];
  return { indices: mesh.indices, positions: mesh.positions.map((v, i) => v + offset[i % 3]!) };
}
