// The player's hypercar: a spline-lofted body (4.6 x 2.1 x 1.15 m) with active aerodynamics.
import { Mesh, K } from './geometry.js';

const PAINT = { c: [1, 1, 1], r: 0.14, m: 0.8, k: K.PAINT }, GLASS = { c: [0.03, 0.05, 0.08], r: 0.03, m: 0.9, k: K.GLASS };
const CARBON = { c: [0.016, 0.018, 0.022], r: 0.28, m: 0.65 }, BLACK = { c: [0.006, 0.006, 0.008], r: 0.7 };
const TITAN = { c: [0.16, 0.15, 0.17], r: 0.34, m: 0.95 }, CALIPER = { c: [0.9, 0.55, 0.02], r: 0.3, m: 0.5 };
const lamp = (k, c) => ({ c, r: 0.1, k });
const HEAD = lamp(K.HEAD, [0.9, 0.95, 1]), TAIL = lamp(K.TAIL, [0.7, 0.01, 0.02]), DRL = lamp(K.NEON, [0.3, 0.9, 1]);

// stations: z, half width, floor, sill-to-fender height, centre line height, flank channel depth
const S = [[-2.3, 0.6, 0.16, 0.3, 0.28, 0], [-1.98, 1.0, 0.14, 0.52, 0.42, 0], [-1.62, 1.07, 0.14, 0.86, 0.54, 0], [-1.24, 1.07, 0.14, 0.86, 0.6, 0], [-0.82, 0.9, 0.16, 0.62, 0.7, 0.05],
  [-0.1, 0.88, 0.16, 0.6, 0.74, 0.18], [0.62, 0.95, 0.16, 0.72, 0.8, 0.24], [0.96, 1.08, 0.17, 0.96, 0.82, 0.02], [1.62, 1.09, 0.2, 0.98, 0.84, 0], [2.02, 1.02, 0.28, 0.86, 0.82, 0], [2.28, 0.92, 0.38, 0.8, 0.78, 0]];
function at(z) {
  const i = Math.max(0, S.findIndex((s, k) => z <= S[k + 1]?.[0])), a = S[i], b = S[i + 1] ?? a;
  const t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0] || 1)));
  return a.map((v, k) => v + (b[k] - v) * t);
}
function section(z) {
  const [, w, f, h, mid, cut] = at(z);
  const arch = [-1.45, 1.3].reduce((y, a) => (Math.abs(z - a) < 0.44 ? Math.max(y, 0.36 + Math.sqrt(0.44 ** 2 - (z - a) ** 2)) : y), f);
  const top = Math.max(h, arch + 0.04), y = (k) => Math.max(arch, f + (top - f) * k);
  const side = [[w * 0.88, arch], [w, y(0.22)], [w - cut, y(0.34)], [w - cut, y(0.66)], [w * 1.02, y(0.8)], [w * 0.88, top], [w * 0.66, (top + mid) / 2 + 0.03], [w * 0.3, mid - 0.02]];
  return [[0, f, z], ...side.map((p) => [...p, z]), [0, mid + 0.02, z], ...side.reverse().map(([x, v]) => [-x, v, z])];
}
// 3 x 5 technical lettering painted as raised blocks on the flank
const GLYPHS = { N: '57775', C: '34443', '7': '71222', '-': '00700' };

export function hyperBody() {
  const mesh = new Mesh(), zs = [...new Set([...S.map((s) => s[0]), -1.89, -1.45, -1.01, 0.86, 1.3, 1.74])].sort((a, b) => a - b);
  const rings = zs.map(section), last = rings[0].length - 1;
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j <= last; j++) {
    const k = (j + 1) % (last + 1);
    mesh.quad(rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k], j < 2 || j > last - 2 || j === 3 || j === last - 3 ? CARBON : PAINT);
  }
  mesh.cap(rings[0], CARBON); mesh.cap(rings[rings.length - 1], BLACK);
  // teardrop canopy with a carbon spine
  const roof = [[-1.0, 0.5, 0.7], [-0.6, 0.6, 0.93], [-0.1, 0.57, 1.12], [0.35, 0.54, 1.15], [0.9, 0.45, 1.03], [1.55, 0.22, 0.85]];
  const cab = roof.map(([z, w, y]) => [[w * 1.3, 0.66, z], [w * 1.1, (y + 0.7) / 2, z], [w * 0.78, y - 0.03, z], [w * 0.2, y, z], [-w * 0.2, y, z], [-w * 0.78, y - 0.03, z], [-w * 1.1, (y + 0.7) / 2, z], [-w * 1.3, 0.66, z]]);
  mesh.loft(cab, (i, j) => (j === 3 || (i === 4 && j < 7) ? CARBON : GLASS));
  // line(z, j, ...) lays a strip on the body surface along cross-section point j, on both sides
  const line = (from, to, j, size, m, lift = 0.008) => {
    for (let z = from; z < to - 1e-6; z += 0.09) for (const s of [j, last + 1 - j]) {
      const p = section(z)[s], q = section(Math.min(to, z + 0.09))[s];
      mesh.quad([p[0], p[1] + lift, p[2]], [q[0], q[1] + lift, q[2]], [q[0], q[1] + lift + size, q[2]], [p[0], p[1] + lift + size, p[2]], m);
    }
  };
  line(-2.25, -1.75, 6, 0.022, DRL); line(-2.05, -1.6, 5, 0.012, DRL);   // blade headlight signature
  line(-1.0, 2.0, 7, 0.008, BLACK); line(-2.1, -1.0, 8, 0.008, BLACK);   // panel gaps
  line(-0.75, 1.0, 2, 0.02, CARBON); line(1.75, 2.28, 6, 0.018, TAIL);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) { // laser projectors in a housing
      mesh.box(s * (0.5 + i * 0.11), 0.425 - i * 0.004, -2.17, 0.075, 0.035, 0.09, HEAD);
      mesh.box(s * (0.5 + i * 0.11), 0.455 - i * 0.004, -2.16, 0.095, 0.012, 0.12, TITAN);
    }
    mesh.box(s * 0.55, 0.26, -2.27, 0.48, 0.14, 0.08, BLACK); // intakes and vanes
    for (let i = 0; i < 3; i++) mesh.box(s * 0.55, 0.215 + i * 0.045, -2.32, 0.46, 0.008, 0.02, CARBON);
    mesh.box(s * 0.98, 0.34, -2.02, 0.16, 0.018, 0.3, CARBON); mesh.box(s * 0.99, 0.45, -1.98, 0.14, 0.016, 0.24, CARBON); // canards
    mesh.box(s * 0.82, 0.5, 0.55, 0.05, 0.28, 0.42, BLACK); // side duct with titanium blades
    for (let i = 0; i < 3; i++) mesh.box(s * 0.88, 0.42 + i * 0.09, 0.55, 0.1, 0.012, 0.36, TITAN);
    mesh.box(s * 0.99, 0.17, -0.08, 0.14, 0.05, 1.95, CARBON); mesh.box(s * 1.06, 0.2, 0.82, 0.02, 0.09, 0.2, CARBON); // skirts
    mesh.box(s * 1.05, 0.86, -0.7, 0.22, 0.055, 0.12, CARBON); mesh.box(s * 0.92, 0.82, -0.66, 0.18, 0.02, 0.04, TITAN); // camera mirrors
    for (let i = 0; i < 6; i++) mesh.box(s * 0.36, 0.665 + i * 0.012, -1.45 + i * 0.09, 0.24, 0.01, 0.04, BLACK); // hood extractors
    mesh.box(s * 0.62, 0.69, 2.29, 0.5, 0.022, 0.03, TAIL); mesh.box(s * 0.86, 0.62, 2.29, 0.03, 0.16, 0.03, TAIL); mesh.box(s * 0.66, 0.62, 2.29, 0.34, 0.016, 0.03, TAIL);
    mesh.box(s * 0.27, 0.56, 2.29, 0.12, 0.028, 0.03, lamp(19, [0.5, 0.5, 0.5]));
    const turn = lamp(s < 0 ? 17 : 18, [0.35, 0.16, 0.01]);
    mesh.box(s * 0.82, 0.56, 2.29, 0.14, 0.022, 0.03, turn); mesh.box(s * 0.84, 0.36, -2.2, 0.2, 0.02, 0.05, turn); mesh.box(s * 1.165, 0.86, -0.7, 0.012, 0.022, 0.1, turn);
    for (const z of [-1.45, 1.3]) { mesh.box(s * 0.82, 0.47, z + 0.17, 0.06, 0.13, 0.19, CALIPER); mesh.box(s * 0.76, 0.36, z, 0.05, 0.44, 0.44, TITAN); }
    for (const x of [0.13, 0.27]) { mesh.box(s * x, 0.7, 2.3, 0.11, 0.09, 0.05, TITAN); mesh.box(s * x, 0.7, 2.33, 0.075, 0.06, 0.01, BLACK); } // high exhausts
  }
  line(-2.0, -0.9, 6, 0.012, DRL); line(-0.82, 0.62, 3, 0.014, DRL); line(0.96, 2.2, 6, 0.012, DRL); // neon edge strips
  const CELL = lamp(K.NEON, [0.1, 0.9, 1]), RED = lamp(K.NEON, [1, 0.05, 0.1]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) { // exposed energy cells and conduits behind the cabin
      mesh.box(s * 0.56, 0.875, 1.2 + i * 0.13, 0.17, 0.05, 0.085, TITAN); mesh.box(s * 0.56, 0.905, 1.2 + i * 0.13, 0.11, 0.012, 0.04, CELL);
    }
    mesh.box(s * 0.42, 0.87, 1.4, 0.025, 0.035, 0.66, CALIPER);
    for (const z of [-1.45, 1.3]) { // bolted arch flares
      for (let i = -3; i <= 3; i++) { const a = i * 0.36; mesh.box(s * (z < 0 ? 1.08 : 1.1), 0.36 + Math.cos(a) * 0.47, z + Math.sin(a) * 0.47, 0.06, 0.07, 0.17, CARBON); mesh.box(s * (z < 0 ? 1.115 : 1.135), 0.36 + Math.cos(a) * 0.47, z + Math.sin(a) * 0.47, 0.012, 0.022, 0.022, TITAN); }
    }
    for (let i = 0; i < 9; i++) mesh.box(s * (0.2 + i * 0.033), 0.29, -2.31, 0.008, 0.1, 0.012, TITAN); // radiator mesh
    for (let i = 0; i < 3; i++) mesh.box(s * 0.78, 0.6 - i * 0.05, -2.06, 0.1, 0.012, 0.03, i ? CELL : RED); // status LEDs
    mesh.box(s * 0.12, 0.3, -2.32, 0.07, 0.07, 0.03, BLACK); mesh.box(s * 0.12, 0.3, -2.34, 0.03, 0.03, 0.01, RED); // sensors
  }
  // asymmetry: stacked intake on the left shoulder, sensor mast and lettering on the right
  for (let i = 0; i < 4; i++) mesh.box(-0.76, 0.9 + i * 0.035, 0.98 - i * 0.02, 0.24 - i * 0.02, 0.016, 0.42, i % 2 ? TITAN : CARBON);
  mesh.box(0.8, 1.02, 1.05, 0.015, 0.24, 0.015, TITAN); mesh.box(0.8, 1.15, 1.05, 0.04, 0.025, 0.06, RED);
  [...'NC-77'].forEach((ch, n) => [...GLYPHS[ch]].forEach((row, j) => {
    for (let i = 0; i < 3; i++) if (Number(row) & (4 >> i)) mesh.box(1.1, 0.74 - j * 0.028, 1.86 - (n * 4 + i) * 0.028, 0.012, 0.024, 0.024, CELL);
  }));
  mesh.box(0, 0.62, 2.29, 0.4, 0.012, 0.03, TAIL);
  mesh.box(0, 0.14, -2.27, 1.86, 0.035, 0.32, CARBON); // splitter
  mesh.box(0, 0.3, 2.12, 1.8, 0.03, 0.34, CARBON);
  for (let i = -4; i <= 4; i++) mesh.box(i * 0.2, 0.27, 2.16, 0.022, 0.2, 0.42, CARBON); // diffuser
  for (let i = 0; i < 6; i++) mesh.box(0, 0.855 - i * 0.004, 1.6 + i * 0.08, 0.56 - i * 0.02, 0.012, 0.032, BLACK); // cooling louvres
  mesh.box(0, 1.19, 0.25, 0.14, 0.07, 0.5, CARBON); // roof scoop
  return mesh;
}
/** Active rear wing, modelled around its hinge so it can rise and tilt. */
export function activeWing() {
  const mesh = new Mesh();
  mesh.box(0, 0, 0, 1.94, 0.028, 0.32, CARBON); mesh.box(0, 0.02, 0.15, 1.9, 0.014, 0.02, TAIL);
  for (const s of [-1, 1]) { mesh.box(s * 0.98, -0.02, 0, 0.025, 0.11, 0.36, CARBON); mesh.box(s * 0.55, -0.09, 0, 0.04, 0.18, 0.09, TITAN); }
  return mesh;
}
export function frontFlaps() {
  const mesh = new Mesh();
  for (const s of [-1, 1]) mesh.box(s * 0.5, 0, 0, 0.42, 0.014, 0.16, CARBON);
  return mesh;
}
