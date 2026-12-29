// The player's hypercar: a spline-lofted body (4.6 x 2.1 x 1.15 m) with active aerodynamics.
import { Mesh, K } from './geometry.js';

const PAINT = { c: [1, 1, 1], r: 0.14, m: 0.8, k: K.PAINT }, GLASS = { c: [0.03, 0.05, 0.08], r: 0.03, m: 0.9, k: K.GLASS };
const CARBON = { c: [0.016, 0.018, 0.022], r: 0.28, m: 0.65 }, BLACK = { c: [0.006, 0.006, 0.008], r: 0.7 };
const TITAN = { c: [0.16, 0.15, 0.17], r: 0.34, m: 0.95 }, CALIPER = { c: [0.9, 0.55, 0.02], r: 0.3, m: 0.5 };
const lamp = (k, c) => ({ c, r: 0.1, k });
const HEAD = lamp(K.HEAD, [0.9, 0.95, 1]), TAIL = lamp(K.TAIL, [0.7, 0.01, 0.02]), DRL = lamp(K.NEON, [0.3, 0.9, 1]);

// stations: z, half width, floor, sill-to-fender height, centre line height, flank channel depth
const S = [[-2.3, 0.55, 0.17, 0.34, 0.33, 0], [-2.05, 0.93, 0.15, 0.55, 0.46, 0], [-1.45, 1.05, 0.15, 0.82, 0.58, 0], [-0.85, 0.94, 0.17, 0.68, 0.7, 0.03],
  [0, 0.9, 0.17, 0.66, 0.74, 0.13], [0.7, 0.98, 0.17, 0.78, 0.8, 0.17], [1.3, 1.06, 0.18, 0.95, 0.82, 0.02], [1.9, 1.03, 0.24, 0.9, 0.84, 0], [2.28, 0.9, 0.36, 0.84, 0.8, 0]];
/** Catmull-Rom through the stations, so the surfaces flow instead of stepping. */
function at(z) {
  const i = Math.max(0, Math.min(S.length - 2, S.findIndex((s, k) => z <= S[k + 1]?.[0])));
  const [a, b, c, d] = [S[i - 1] ?? S[i], S[i], S[i + 1], S[i + 2] ?? S[i + 1]], t = Math.max(0, Math.min(1, (z - b[0]) / (c[0] - b[0])));
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
}
function section(z) {
  const [, w, f, h, mid, cut] = at(z);
  const arch = [-1.45, 1.3].reduce((y, a) => (Math.abs(z - a) < 0.44 ? Math.max(y, 0.36 + Math.sqrt(0.44 ** 2 - (z - a) ** 2)) : y), f);
  const top = Math.max(h, arch + 0.04), y = (k) => Math.max(arch, f + (top - f) * k);
  const side = [[w * 0.9, arch], [w * 0.99, y(0.18)], [w - cut, y(0.38)], [w - cut * 1.15, y(0.6)], [w * 1.0, y(0.82)], [w * 0.9, top], [w * 0.7, (top + mid) / 2 + 0.02], [w * 0.36, mid - 0.005]];
  return [[0, f, z], ...side.map((p) => [...p, z]), [0, mid + 0.015, z], ...side.reverse().map(([x, v]) => [-x, v, z])];
}

export function hyperBody() {
  const mesh = new Mesh(), N = 56, rings = Array.from({ length: N + 1 }, (_, i) => section(-2.3 + (i / N) * 4.58));
  const last = rings[0].length - 1;
  mesh.loft(rings, (i, j) => (j < 2 || j > last - 2 ? CARBON : PAINT));
  mesh.cap(rings[0], CARBON); mesh.cap(rings[N], BLACK);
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
