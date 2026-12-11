// Matriks 4x4 kolom-mayor seperlunya.
export type Mat4 = Float32Array;
export const identity = (): Mat4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r]! * b[c * 4]! + a[r + 4]! * b[c * 4 + 1]! + a[r + 8]! * b[c * 4 + 2]! + a[r + 12]! * b[c * 4 + 3]!;
  return o;
}
export function translate(x: number, y: number, z: number): Mat4 { const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; }
export function scale(x: number, y: number, z: number): Mat4 { const m = identity(); m[0] = x; m[5] = y; m[10] = z; return m; }
export function rotate(axis: 'x' | 'y' | 'z', a: number): Mat4 {
  const m = identity(), c = Math.cos(a), s = Math.sin(a);
  const [i, j] = axis === 'x' ? [1, 2] : axis === 'y' ? [2, 0] : [0, 1];
  m[i! * 4 + i!] = c; m[j! * 4 + j!] = c; m[i! * 4 + j!] = s; m[j! * 4 + i!] = -s;
  return m;
}
export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = (2 * far * near) / (near - far);
  return m;
}
export function ortho(h: number, near: number, far: number): Mat4 {
  const m = identity(); m[0] = 1 / h; m[5] = 1 / h; m[10] = -2 / (far - near); m[14] = -(far + near) / (far - near);
  return m;
}
export function lookAt(eye: number[], target: number[]): Mat4 {
  const n = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const z = n([eye[0]! - target[0]!, eye[1]! - target[1]!, eye[2]! - target[2]!]);
  const x = n([z[2]!, 0, -z[0]!]);
  const y = [z[1]! * x[2]! - z[2]! * x[1]!, z[2]! * x[0]! - z[0]! * x[2]!, z[0]! * x[1]! - z[1]! * x[0]!];
  const dot = (a: number[]) => a[0]! * eye[0]! + a[1]! * eye[1]! + a[2]! * eye[2]!;
  return new Float32Array([x[0]!, y[0]!, z[0]!, 0, x[1]!, y[1]!, z[1]!, 0, x[2]!, y[2]!, z[2]!, 0, -dot(x), -dot(y), -dot(z), 1]);
}
