// Avatar modular procedural. Data murni (tanpa WebGL) sehingga bisa diuji dan nanti diganti asset glTF.
import { ellipsoid, loft, parametric, tiltX, tube, type Mesh, type Ring, type Vec3 } from '../studio/geometry.ts';
import { findItem, tierOf, type Bundle, type Customization, type Slot } from './catalog.ts';

export type Node = 'root' | 'torso' | 'head' | 'armL' | 'armR' | 'legL' | 'legR';
export type Surface = 'cloth' | 'skin' | 'leather' | 'gold' | 'hair' | 'gloss';
export interface Part {
  name: string; node: Node; surface: Surface; color: string; mesh: Mesh;
  slot?: Slot; pattern?: 'plaid';
}

export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => mix(v).toString(16).padStart(2, '0')).join('');
}
/** Bundle memakai bentuk dasar yang sudah ada, lalu ditambah aksen sesuai tingkatnya. */
const BASE: Record<string, string> = {
  koko_b100: 'koko_putih', koko_b200: 'koko_modern', koko_b300: 'koko_hitam',
  peci_b100: 'peci', peci_b200: 'peci', peci_b300: 'peci',
  gamis_b100: 'gamis', gamis_b200: 'gamis_modern', gamis_b300: 'abaya',
  khimar_b100: 'khimar', khimar_b200: 'khimar', khimar_b300: 'khimar',
};
const styleOf = (id: string) => BASE[id] ?? id;
/** Lambang kecil di dada (tiap bundle), selempang (200, 300), dan pundak berlambang (300). Semuanya di badan, tidak di wajah. */
function tierBadge(add: Add, tier: Bundle, body: Ring[], exp: number, slot: Slot) {
  const a = tier.accent;
  const z = (x: number, y: number) => surfaceZ(body, x, y, 1, exp, 0.012);
  add('badge', 'torso', 'gold', a, ellipsoid([0.085, 1.2, z(0.085, 1.2)], [0.032, 0.032, 0.008], 16), slot);
  add('badge-gem', 'torso', 'gloss', shade(a, 0.35), ellipsoid([0.085, 1.2, z(0.085, 1.2) + 0.006], [0.014, 0.014, 0.006], 12), slot);
  if (tier.points >= 200) {
    const pts = [[0.15, 1.34], [0.08, 1.2], [0.0, 1.07], [-0.08, 0.95], [-0.14, 0.86]].map(([x, y]) => [x!, y!, z(x!, y!) + 0.004, 0.017] as [number, number, number, number]);
    add('sash', 'torso', 'cloth', a, tube(pts, 10), slot);
  }
  if (tier.points >= 300) for (const s of [-1, 1]) {
    add('epaulette', 'torso', 'gold', a, ellipsoid([s * 0.158, 1.372, 0], [0.064, 0.012, 0.058], 16), slot);
    add('epaulette-fringe', 'torso', 'gold', shade(a, -0.2), tube([[s * 0.11, 1.366, 0.052, 0.006], [s * 0.2, 1.362, 0.052, 0.006]], 8), slot);
  }
}
const legNode = (side: number): Node => (side > 0 ? 'legL' : 'legR');
const SKIN = '#d9a47e', HAIR = '#241a16', GOLD = '#d2ac5a';

/** Jari-jari penampang pada ketinggian y (interpolasi linear antar ring). */
function radiusAt(rings: Ring[], y: number): { rx: number; rz: number } {
  const sorted = [...rings].sort((a, b) => a[0] - b[0]);
  let lo = sorted[0]!, hi = sorted[sorted.length - 1]!;
  for (const r of sorted) { if (r[0] <= y) lo = r; if (r[0] >= y) { hi = r; break; } }
  const t = hi[0] === lo[0] ? 0 : (y - lo[0]) / (hi[0] - lo[0]);
  return { rx: lo[1] + (hi[1] - lo[1]) * t, rz: lo[2] + (hi[2] - lo[2]) * t };
}
/** z permukaan depan (dir=1) atau belakang (-1) pada posisi x,y. */
function surfaceZ(rings: Ring[], x: number, y: number, dir: 1 | -1, exp = 2, lift = 0.006): number {
  const { rx, rz } = radiusAt(rings, y);
  return dir * (rz * Math.max(0, 1 - Math.abs(x / rx) ** exp) ** (1 / exp) + lift);
}
/** Pita yang menempel di permukaan depan. */
function frontStrip(rings: Ring[], x: number, yTop: number, yBottom: number, r: number, exp = 2): Mesh {
  return tube(Array.from({ length: 12 }, (_, i) => {
    const y = yTop + ((yBottom - yTop) * i) / 11;
    return [x, y, surfaceZ(rings, x, y, 1, exp, r * 0.3), r] as [number, number, number, number];
  }), 10);
}
const band = (rings: Ring[], y: number, height: number, grow = 0.006): Mesh => loft(
  [y - height / 2, y, y + height / 2].map((v) => { const r = radiusAt(rings, v); return [v, r.rx + grow, r.rz + grow] as Ring; }));

export function buildCharacter(c: Customization): Part[] {
  const parts: Part[] = [];
  const add = (name: string, node: Node, surface: Surface, color: string, mesh: Mesh, slot?: Slot, pattern?: 'plaid') =>
    parts.push({ name, node, surface, color, mesh, slot, pattern });
  const colorOf = (slot: Slot) => c.colors[slot] ?? findItem(c.outfit[slot]!)!.color;

  // ---- wajah
  add(c.gender === 'akhwat' ? 'face' : 'head', 'head', 'skin', SKIN, ellipsoid([0, 1.57, 0], [0.125, 0.145, 0.128], 48));
  // ATURAN DESAIN WAJIB: tidak ada mata, alis, atau penutup mata pada karakter apa pun.
  // Semua karakter (pemain, orang tua, NPC) harus dibuat lewat fungsi ini. Dijaga oleh tests/character.test.ts.
  add('nose', 'head', 'skin', shade(SKIN, -0.04), ellipsoid([0, 1.545, 0.126], [0.016, 0.021, 0.014], 16));
  add('mouth', 'head', 'skin', '#a85f57', tube([[-0.026, 1.504, 0.112, 0.002], [0, 1.497, 0.1185, 0.0042], [0.026, 1.504, 0.112, 0.002]], 8));

  // ---- tangan
  for (const [node, s] of [['armL', 1], ['armR', -1]] as const) {
    add('hand', node, 'skin', SKIN, ellipsoid([s * 0.272, 0.785, 0.022], [0.031, 0.056, 0.026], 20));
    add('hand', node, 'skin', SKIN, tube([[s * 0.255, 0.81, 0.035, 0.014], [s * 0.245, 0.778, 0.05, 0.011]], 10));
  }
  const sleeves = (slot: Slot, color: string, width: number, trim: string) => {
    for (const [node, s] of [['armL', 1], ['armR', -1]] as const) {
      add('shoulder', 'torso', 'cloth', color, ellipsoid([s * 0.158, 1.318, 0], [0.074, 0.066, 0.072], 24), slot);
      add('sleeve', node, 'cloth', color, tube([[s * 0.165, 1.325, 0, 0.066], [s * 0.225, 1.23, 0, 0.062],
        [s * 0.252, 1.07, 0, 0.052], [s * 0.268, 0.93, 0.012, 0.048 * width], [s * 0.272, 0.828, 0.02, 0.043 * width]], 20), slot);
      add('cuff', node, 'cloth', trim, tube([[s * 0.2713, 0.848, 0.019, 0.045 * width], [s * 0.2721, 0.826, 0.02, 0.045 * width]], 20, false), slot);
    }
  };

  if (c.gender === 'ikhwan') buildIkhwan(c, add, colorOf, sleeves);
  else buildAkhwat(c, add, colorOf, sleeves);
  return parts;
}

type Add = (n: string, node: Node, s: Surface, color: string, m: Mesh, slot?: Slot, pattern?: 'plaid') => void;
type Sleeves = (slot: Slot, color: string, width: number, trim: string) => void;

function buildIkhwan(c: Customization, add: Add, colorOf: (s: Slot) => string, sleeves: Sleeves) {
  // Tudung rambut: dibuat pada bola satuan, dimiringkan, LALU diskalakan, agar selalu di luar kepala.
  const cap = tiltX(ellipsoid([0, 0, 0], [1, 1, 1], 48, 0, 1.55), -0.74, 0, 0);
  const size = [0.1315, 0.1525, 0.1345], center = [0, 1.571, -0.002];
  add('hair', 'head', 'hair', HAIR, { indices: cap.indices, positions: cap.positions.map((v, i) => center[i % 3]! + v * size[i % 3]!) });
  for (const x of [-0.124, 0.124]) add('ear', 'head', 'skin', SKIN, ellipsoid([x, 1.555, 0.004], [0.018, 0.03, 0.02], 16));
  add('neck', 'torso', 'skin', shade(SKIN, -0.08), tube([[0, 1.36, 0, 0.055], [0, 1.47, 0, 0.052]], 24));

  const topTier = tierOf(c.outfit.top);
  const top = styleOf(c.outfit.top!), color = colorOf('top');
  const shirt = top === 'kemeja_muslim';
  const hem: Ring = shirt ? [0.84, 0.188, 0.138] : [0.66, 0.212, 0.158];
  const body: Ring[] = [hem, [0.9, 0.18, 0.132], [1.03, 0.166, 0.12], [1.2, 0.196, 0.134], [1.31, 0.208, 0.122], [1.37, 0.17, 0.1], [1.425, 0.068, 0.064]];
  add('top', 'torso', 'cloth', color, loft(body, { exp: 2.3 }), 'top');
  const light = parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16) + parseInt(color.slice(5), 16) > 500;
  const detail = shade(color, light ? -0.13 : 0.16);
  add('hem', 'torso', 'cloth', detail, band(body, hem[0] + 0.014, 0.018, 0.004), 'top');
  sleeves('top', color, 1, topTier?.accent ?? detail);

  if (shirt) { // kerah lipat, kancing sampai bawah, saku
    for (const s of [-1, 1]) add('collar', 'torso', 'cloth', shade(color, 0.22),
      tube([[s * 0.012, 1.397, 0.097, 0.006], [s * 0.045, 1.372, 0.12, 0.019], [s * 0.075, 1.402, 0.078, 0.008]], 12), 'top');
    add('placket', 'torso', 'cloth', detail, frontStrip(body, 0, 1.37, 0.86, 0.012, 2.3), 'top');
    add('pocket', 'torso', 'cloth', detail, tube([[0.055, 1.22, surfaceZ(body, 0.055, 1.22, 1, 2.3), 0.007], [0.125, 1.22, surfaceZ(body, 0.125, 1.22, 1, 2.3), 0.007]], 10), 'top');
  } else {
    const trim = top === 'koko_hitam' ? GOLD : detail;
    add('collar', 'torso', 'cloth', trim, loft([[1.402, 0.076, 0.072], [1.447, 0.06, 0.058]]), 'top');
    if (top === 'koko_modern') { // panel kontras asimetris
      add('panel', 'torso', 'cloth', shade(color, 0.55), frontStrip(body, 0.062, 1.365, 0.68, 0.019, 2.3), 'top');
      add('panel-line', 'torso', 'gold', GOLD, frontStrip(body, 0.094, 1.35, 0.68, 0.0045, 2.3), 'top');
    } else {
      add('placket', 'torso', 'cloth', trim, frontStrip(body, 0, 1.395, 1.04, 0.013, 2.3), 'top');
      if (top === 'koko_hitam') for (const x of [-0.034, 0.034])
        add('embroidery', 'torso', 'gold', GOLD, frontStrip(body, x, 1.38, 1.07, 0.0035, 2.3), 'top');
    }
  }
  const buttonX = top === 'koko_modern' ? 0.062 : 0;
  for (const y of [1.34, 1.265, 1.19, 1.115]) add('button', 'torso', 'gloss', top === 'koko_hitam' ? GOLD : shade(color, -0.45),
    ellipsoid([buttonX, y, surfaceZ(body, buttonX, y, 1, 2.3, 0.019)], [0.008, 0.008, 0.005], 10), 'top');

  if (topTier) tierBadge(add, topTier, body, 2.3, 'top');

  const bottom = colorOf('bottom');
  if (c.outfit.bottom === 'sarung') {
    add('sarong', 'root', 'cloth', bottom, loft([[0.135, 0.192, 0.152], [0.45, 0.182, 0.138], [0.75, 0.178, 0.132], [0.96, 0.17, 0.124]], { exp: 2.4, wave: 0.012 }), 'bottom', 'plaid');
    add('sarong-fold', 'root', 'cloth', shade(bottom, -0.22), tube([[0.045, 0.66, 0.142, 0.012], [0.052, 0.4, 0.145, 0.012], [0.056, 0.15, 0.158, 0.012]], 10), 'bottom');
    for (const s of [-1, 1]) add('leg', legNode(s), 'skin', SKIN, tube([[s * 0.085, 0.3, 0, 0.05], [s * 0.09, 0.07, 0, 0.037]]));
  } else {
    add('hips', 'root', 'cloth', bottom, loft([[0.75, 0.11, 0.08], [0.82, 0.17, 0.115], [0.95, 0.165, 0.115]]), 'bottom');
    for (const s of [-1, 1]) add('trouser', legNode(s), 'cloth', bottom, tube([[s * 0.082, 0.86, 0, 0.09], [s * 0.095, 0.55, 0, 0.068], [s * 0.1, 0.3, 0, 0.06], [s * 0.102, 0.095, 0.004, 0.056]], 24), 'bottom');
  }

  for (const s of [-1, 1]) {
    const x = s * 0.1;
    if (c.outfit.footwear === 'sandal') {
      const strap = colorOf('footwear');
      add('foot', legNode(s), 'skin', SKIN, ellipsoid([x, 0.062, 0.055], [0.05, 0.036, 0.104]), 'footwear');
      add('sole', legNode(s), 'leather', shade(strap, -0.3), ellipsoid([x, 0.022, 0.052], [0.062, 0.02, 0.13]), 'footwear');
      for (const k of [-1, 1]) add('strap', legNode(s), 'leather', strap, tube([[x + k * 0.054, 0.036, 0.055, 0.009], [x + k * 0.038, 0.09, 0.085, 0.01], [x, 0.099, 0.1, 0.01]], 10), 'footwear');
    } else {
      add('shoe', legNode(s), 'leather', '#2a2523', ellipsoid([x, 0.055, 0.045], [0.064, 0.052, 0.122]));
    }
  }
  const headColor = c.outfit.head ? colorOf('head') : '';
  const headTier = tierOf(c.outfit.head), headKind = c.outfit.head ? styleOf(c.outfit.head) : '';
  if (headKind === 'peci') {
    add('peci', 'head', 'cloth', headColor, loft([[1.638, 0.134, 0.14, -0.006], [1.69, 0.114, 0.122, -0.006], [1.728, 0.072, 0.078, -0.006], [1.744, 0, 0, -0.006]]), 'head');
    add('peci-band', 'head', 'cloth', shade(headColor, -0.14), loft([[1.637, 0.136, 0.142, -0.006], [1.657, 0.132, 0.138, -0.006]]), 'head');
    if (headTier) { // pita aksen + permata kecil di depan peci
      add('peci-trim', 'head', 'gold', headTier.accent, loft([[1.652, 0.1345, 0.1405, -0.006], [1.664, 0.134, 0.14, -0.006]]), 'head');
      add('peci-gem', 'head', 'gloss', headTier.accent, ellipsoid([0, 1.676, 0.132], [0.017, 0.017, 0.007], 12), 'head');
    }
  } else if (headKind === 'songkok') {
    add('songkok', 'head', 'cloth', headColor, loft([[1.634, 0.133, 0.14, -0.006], [1.7, 0.127, 0.143, -0.006], [1.76, 0.116, 0.14, -0.006], [1.766, 0.09, 0.115, -0.006], [1.767, 0, 0, -0.006]], { exp: 2.5 }), 'head');
  }
  if (c.outfit.bag) buildBag(add, colorOf('bag'), body, 2.3, tierOf(c.outfit.bag)?.accent);
}

function buildAkhwat(c: Customization, add: Add, colorOf: (s: Slot) => string, sleeves: Sleeves) {
  const dressTier = tierOf(c.outfit.dress);
  const kind = styleOf(c.outfit.dress!), color = colorOf('dress');
  const abaya = kind === 'abaya';
  const flare = abaya ? 1.08 : 1;
  const body: Ring[] = [[0.072, 0.3 * flare, 0.235 * flare], [0.3, 0.262 * flare, 0.205 * flare], [0.62, 0.212, 0.168], [0.9, 0.176, 0.136],
    [1.04, abaya ? 0.172 : 0.152, abaya ? 0.132 : 0.116], [1.2, 0.18, 0.13], [1.31, 0.2, 0.12], [1.37, 0.17, 0.1], [1.43, 0.068, 0.064]];
  add('dress', 'torso', 'cloth', color, loft(body, { wave: 0.028, seg: 112 }), 'dress');
  const hemRings = (from: number, to: number): Ring[] => [from, (from + to) / 2, to].map((y) => {
    const r = radiusAt(body, y);
    return [y, r.rx + 0.004, r.rz + 0.004];
  });
  const detail = shade(color, 0.2);
  sleeves('dress', color, abaya ? 1.45 : 1.08, dressTier?.accent ?? (abaya ? GOLD : detail));
  if (kind === 'gamis') {
    add('hem', 'torso', 'cloth', detail, loft(hemRings(0.078, 0.115), { wave: 0.028, seg: 112 }), 'dress');
  } else if (kind === 'gamis_modern') {
    add('belt', 'torso', 'cloth', shade(color, 0.5), band(body, 1.02, 0.05), 'dress');
    for (const x of [-0.07, 0.07]) add('panel', 'torso', 'cloth', shade(color, 0.42), frontStrip(body, x, 0.99, 0.11, 0.011), 'dress');
    add('hem', 'torso', 'cloth', shade(color, 0.5), loft(hemRings(0.078, 0.16), { wave: 0.028, seg: 112 }), 'dress');
  } else {
    add('front', 'torso', 'cloth', shade(color, -0.35), frontStrip(body, 0, 1.2, 0.1, 0.022), 'dress');
    for (const x of [-0.03, 0.03]) add('trim', 'torso', 'gold', GOLD, frontStrip(body, x, 1.2, 0.1, 0.005), 'dress');
  }
  if (dressTier) {
    tierBadge(add, dressTier, body, 2, 'dress');
    add('hem-trim', 'torso', 'gold', dressTier.accent, loft(hemRings(0.17, 0.2), { wave: 0.028, seg: 112 }), 'dress');
  }
  for (const s of [-1, 1]) add('shoe', legNode(s), 'leather', '#33282a', ellipsoid([s * 0.095, 0.05, 0.1], [0.062, 0.048, 0.19]));

  // ---- penutup kepala: tudung berbingkai wajah + juntaian menutup leher, dada, dan bahu
  const headTier = tierOf(c.outfit.head);
  const kindHead = styleOf(c.outfit.head!), hijab = colorOf('head');
  const H = { y: 1.566, z: -0.004, rx: 0.15, ry: 0.169, rz: 0.151 };
  const open = { w: 0.098, h: 0.113, drop: 0.012 };
  const rim = (beta: number) => { // sinus sudut bukaan wajah pada arah beta (0 = atas)
    const a = (H.rx * Math.sin(beta) / open.w) ** 2 + (H.ry * Math.cos(beta) / open.h) ** 2;
    const b = 2 * H.ry * Math.cos(beta) * open.drop / open.h ** 2;
    const k = (open.drop / open.h) ** 2 - 1;
    return Math.asin(Math.min(1, (-b + Math.sqrt(b * b - 4 * a * k)) / (2 * a)));
  };
  const hood = (alpha: number, beta: number): Vec3 =>
    [H.rx * Math.sin(alpha) * Math.sin(beta), H.y + H.ry * Math.sin(alpha) * Math.cos(beta), H.z + H.rz * Math.cos(alpha)];
  add('hood', 'head', 'cloth', hijab, parametric(30, 64, (u, v) => {
    const beta = v * Math.PI * 2, a0 = rim(beta);
    return hood(a0 + (Math.PI - a0) * u, beta);
  }), 'head');
  add('inner-edge', 'head', 'cloth', shade(hijab, -0.2), tube(Array.from({ length: 33 }, (_, i) => {
    const beta = (i / 32) * Math.PI * 2;
    return [...hood(rim(beta), beta), 0.0085] as [number, number, number, number];
  }), 10, false), 'head');

  const hem: Record<string, Ring[]> = {
    khimar: [[0.97, 0.335, 0.2], [1.07, 0.325, 0.19]],
    hijab_panjang: [[0.78, 0.338, 0.222], [0.95, 0.328, 0.2], [1.1, 0.318, 0.188]],
    jilbab_syari: [[0.5, 0.378, 0.272], [0.72, 0.358, 0.236], [0.92, 0.34, 0.21], [1.1, 0.326, 0.19]],
  };
  const cape: Ring[] = [...hem[kindHead]!, [1.23, 0.302, 0.17], [1.33, 0.262, 0.15], [1.395, 0.165, 0.132], [1.44, 0.112, 0.108], [1.47, 0.09, 0.086]];
  add('cape', 'torso', 'cloth', hijab, loft(cape, { exp: 2.2, wave: 0.03, seg: 112 }), 'head');
  const edge = cape[0]![0];
  add('cape-edge', 'torso', 'cloth', shade(hijab, -0.14),
    loft([edge + 0.002, edge + 0.014, edge + 0.028].map((y) => { const r = radiusAt(cape, y); return [y, r.rx + 0.004, r.rz + 0.004] as Ring; }), { exp: 2.2, wave: 0.03, seg: 112 }), 'head');
  if (headTier) { // bros di dada pada juntaian khimar
    const bz = surfaceZ(cape, 0, 1.3, 1, 2.2, 0.012);
    add('brooch', 'torso', 'gold', headTier.accent, ellipsoid([0, 1.3, bz], [0.03, 0.03, 0.01], 16), 'head');
    add('brooch-gem', 'torso', 'gloss', shade(headTier.accent, 0.35), ellipsoid([0, 1.3, bz + 0.008], [0.013, 0.013, 0.006], 12), 'head');
  }
  if (c.outfit.bag) buildBag(add, colorOf('bag'), cape, 2.2, tierOf(c.outfit.bag)?.accent);
}

/** Ransel di punggung; talinya menempel di permukaan pakaian terluar. */
function buildBag(add: Add, color: string, outer: Ring[], exp: number, accent = GOLD) {
  const back = Math.max(...[1.0, 1.1, 1.2, 1.28].map((y) => radiusAt(outer, y).rz));
  const z = -(back + 0.058);
  add('bag', 'torso', 'leather', color, loft([[0.96, 0, 0, z], [0.972, 0.11, 0.05, z], [1.04, 0.135, 0.072, z], [1.2, 0.128, 0.07, z], [1.275, 0.1, 0.048, z], [1.29, 0, 0, z]], { exp: 3.5 }), 'bag');
  add('bag-pocket', 'torso', 'leather', shade(color, -0.22), ellipsoid([0, 1.06, z - 0.064], [0.092, 0.062, 0.026]), 'bag');
  add('bag-buckle', 'torso', 'gold', accent, ellipsoid([0, 1.1, z - 0.088], [0.014, 0.011, 0.007], 10), 'bag');
  for (const s of [-1, 1]) {
    const x = s * 0.115;
    const front = [1.09, 1.2, 1.3].map((y) => [x, y, surfaceZ(outer, x, y, 1, exp, 0.012), 0.014] as [number, number, number, number]);
    const rear = [1.31, 1.25].map((y) => [x * 0.75, y, surfaceZ(outer, x * 0.75, y, -1, exp, 0.014), 0.014] as [number, number, number, number]);
    add('strap', 'torso', 'leather', shade(color, -0.1), tube([...front, [x, 1.385, 0.02, 0.014], ...rear], 10), 'bag');
  }
}
