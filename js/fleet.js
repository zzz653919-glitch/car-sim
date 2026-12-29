// Modular traffic vehicles: seven body types, each with its own nose, tail, wheels and aero, in four levels of detail.
import { Mesh, K } from './geometry.js';

const PAINT = (r, m) => ({ c: [1, 1, 1], r, m, k: K.PAINT });
const GLASS = { c: [0.05, 0.08, 0.11], r: 0.04, m: 0.9, k: K.GLASS }, BLACK = { c: [0.012, 0.012, 0.016], r: 0.6 };
const CARBON = { c: [0.018, 0.02, 0.025], r: 0.3, m: 0.6 }, CHROME = { c: [0.72, 0.74, 0.77], r: 0.16, m: 0.95 };
const ALU = { c: [0.45, 0.46, 0.48], r: 0.38, m: 0.9 }, RUBBER = { c: [0.022, 0.022, 0.024], r: 0.92 };
const lamp = (k, c) => ({ c, r: 0.15, k });
const HEAD = lamp(K.HEAD, [0.9, 0.93, 1]), TAIL = lamp(K.TAIL, [0.55, 0.01, 0.01]), DRL = lamp(K.NEON, [0.55, 0.95, 1]);
const LEFT = lamp(17, [0.3, 0.14, 0.01]), RIGHT = lamp(18, [0.3, 0.14, 0.01]), BACK = lamp(19, [0.5, 0.5, 0.5]);

// belt: heights at nose, windscreen base, tail. cab: z of screen base, roof front, roof rear, rear glass base.
export const TYPES = {
  sports: { length: 4.5, width: 2.0, wheelR: 0.35, axle: [-1.4, 1.3], belt: [0.56, 0.82, 0.88], cab: [-0.7, 0.05, 0.6, 1.5], roof: 1.24, paint: [0.18, 0.7], grille: 'mesh', head: 'slit', tail: 'bar', wing: 'high', rim: [5, 0.25, 2], exhaust: 4 },
  sedan: { length: 4.9, width: 1.92, wheelR: 0.34, axle: [-1.5, 1.48], belt: [0.7, 0.96, 1.02], cab: [-1.0, -0.2, 0.9, 1.7], roof: 1.45, paint: [0.24, 0.6], grille: 'slats', head: 'twin', tail: 'split', wing: 'lip', rim: [10, 0, 1], exhaust: 2 },
  suv: { length: 4.8, width: 2.04, wheelR: 0.41, axle: [-1.48, 1.45], belt: [0.95, 1.2, 1.24], cab: [-1.05, -0.45, 1.75, 2.25], roof: 1.86, paint: [0.45, 0.35], grille: 'bars', head: 'stack', tail: 'tall', wing: 'roof', rim: [6, 0, 2], exhaust: 2 },
  coupe: { length: 4.4, width: 1.9, wheelR: 0.34, axle: [-1.35, 1.3], belt: [0.62, 0.88, 0.96], cab: [-0.55, 0.15, 0.55, 1.75], roof: 1.33, paint: [0.14, 0.75], grille: 'mesh', head: 'round', tail: 'quad', wing: 'lip', rim: [7, 0.35, 1], exhaust: 2 },
  ev: { length: 4.6, width: 1.94, wheelR: 0.36, axle: [-1.55, 1.52], belt: [0.66, 0.92, 1.05], cab: [-1.35, -0.3, 0.8, 1.95], roof: 1.52, paint: [0.55, 0.3], grille: 'closed', head: 'blade', tail: 'bar', wing: 'none', rim: [3, 0.5, 4], exhaust: 0 },
  city: { length: 3.6, width: 1.76, wheelR: 0.31, axle: [-1.15, 1.15], belt: [0.76, 0.98, 1.02], cab: [-1.05, -0.45, 1.2, 1.7], roof: 1.62, paint: [0.28, 0.45], grille: 'closed', head: 'round', tail: 'tall', wing: 'roof', rim: [4, 0.2, 3], exhaust: 1 },
  wagon: { length: 4.8, width: 1.9, wheelR: 0.35, axle: [-1.48, 1.46], belt: [0.68, 0.94, 1.02], cab: [-0.95, -0.2, 1.7, 2.25], roof: 1.5, paint: [0.32, 0.65], grille: 'hex', head: 'slit', tail: 'split', wing: 'roof', rim: [5, -0.3, 2], exhaust: 2 },
};

export function carMesh(T, lod) {
  const mesh = new Mesh(), L = T.length / 2, W = T.width / 2, [n, c, t] = T.belt, [zs, rf, rr, ze] = T.cab, paint = PAINT(...T.paint);
  const arch = T.wheelR + 0.06, steps = [44, 26, 12, 6][lod];
  const line = (z) => (z < zs ? n + (c - n) * Math.sqrt((z + L) / (zs + L)) : c + ((t - c) * (z - zs)) / (L - zs));
  const half = (z) => W * (1 - 0.3 * Math.pow(Math.abs(z / L), 4) - (lod < 2 ? 0.05 * Math.max(0, 1 - (z * z) / (0.5 * L * L)) : 0)); // waisted flanks
  const floor = (z) => T.axle.reduce((y, a) => (Math.abs(z - a) < arch ? Math.max(y, T.wheelR + Math.sqrt(arch * arch - (z - a) ** 2)) : y), 0.22);
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const z = -L + (i / steps) * T.length, w = half(z), s = Math.max(line(z), floor(z) + 0.06), f = Math.min(floor(z), s - 0.05);
    const side = [[w * 0.93, f], [w, f + (s - f) * 0.3], [w * 1.01, f + (s - f) * 0.68], [w * 0.94, s - 0.03], [w * 0.72, s + 0.015]];
    return [[0, f, z], ...side.map((p) => [...p, z]), [0, s + 0.035, z], ...side.reverse().map(([x, y]) => [-x, y, z])];
  });
  mesh.loft(rings, (i, j) => (j === 0 || j === rings[0].length - 1 ? CARBON : paint));
  mesh.cap(rings[0], paint); mesh.cap(rings[steps], paint);
  const cab = [[zs, 0.84, line(zs)], [rf, 0.7, T.roof], [rr, 0.69, T.roof], [ze, 0.8, line(ze)]].map(([z, k, y]) => {
    const w = half(z) * k, b = line(z) - 0.02;
    return [[w * (y > b + 0.1 ? 1.16 : 1), b, z], [w, y, z], [0, y + 0.035, z], [-w, y, z], [-w * (y > b + 0.1 ? 1.16 : 1), b, z]];
  });
  mesh.loft(cab, (i, j) => (j === 4 ? BLACK : i === 1 && (j === 1 || j === 2) ? paint : GLASS));

  const nose = -L - 0.015, back = L + 0.015, ny = n - 0.1, ty = t - 0.14, hw = half(-L), tw = half(L);
  for (const s of [-1, 1]) {
    const hx = s * hw * 0.68, tx = s * tw * 0.7;
    const H = (dx, dy, w, h, m) => mesh.box(hx + s * dx, ny + dy, nose, w, h, 0.04, m);
    const R = (dx, dy, w, h, m) => mesh.box(tx + s * dx, ty + dy, back, w, h, 0.04, m);
    if (T.head === 'slit') { H(0, 0, 0.4, 0.035, HEAD); H(0, -0.05, 0.3, 0.012, DRL); }
    else if (T.head === 'twin') { H(-0.09, 0, 0.14, 0.08, HEAD); H(0.09, 0, 0.14, 0.08, HEAD); }
    else if (T.head === 'stack') { H(0, 0.05, 0.3, 0.06, HEAD); H(0, -0.05, 0.3, 0.06, HEAD); }
    else if (T.head === 'round') { H(0, 0, 0.13, 0.09, HEAD); H(0, 0, 0.09, 0.13, HEAD); }
    else { H(0, 0, 0.46, 0.05, HEAD); H(0.2, -0.09, 0.03, 0.14, DRL); }
    if (T.tail === 'bar') R(-0.18, 0, 0.7, 0.04, TAIL);
    else if (T.tail === 'split') { R(0, 0.03, 0.38, 0.035, TAIL); R(0, -0.04, 0.38, 0.035, TAIL); }
    else if (T.tail === 'tall') R(0.12, 0.02, 0.08, 0.36, TAIL);
    else { R(-0.08, 0, 0.1, 0.09, TAIL); R(0.08, 0, 0.1, 0.09, TAIL); }
    if (lod === 3) continue;
    const turn = s < 0 ? LEFT : RIGHT;
    H(0.16, 0.06, 0.1, 0.025, turn); R(0.1, -0.11, 0.18, 0.03, turn); R(-0.22, -0.11, 0.09, 0.03, BACK);
    if (lod === 2) continue;
    const mz = zs + 0.18;
    mesh.box(s * (half(mz) + 0.1), line(mz) + 0.1, mz, 0.2, 0.09, 0.12, paint); // mirror
    mesh.box(s * (half(mz) + 0.1), line(mz) + 0.1, mz + 0.063, 0.17, 0.07, 0.006, CHROME);
    mesh.box(s * (half(0) + 0.012), 0.27, 0, 0.07, 0.09, T.axle[1] - T.axle[0] - 2 * arch, CARBON); // skirt
    if (lod > 0 && T.length > 4) mesh.box(s * (half(mz) + 0.008), line(mz) - 0.16, mz + 0.5, 0.012, 0.03, 0.09, turn);
    H(0, 0.085, 0.44, 0.015, BLACK); H(0, -0.085, 0.44, 0.015, ALU); R(0, 0.075, 0.42, 0.012, BLACK); // lamp housings
    for (const z of [zs + 0.05, (zs + ze) / 2, ze - 0.1]) mesh.box(s * half(z) * 1.012, line(z) - 0.25, z, 0.008, 0.4, 0.012, BLACK); // door gaps
    for (const z of [zs + 0.55, (zs + ze) / 2 + 0.45]) mesh.box(s * half(z) * 1.015, line(z) - 0.12, z, 0.02, 0.03, 0.15, CHROME); // handles
    for (let i = 0; i < 3; i++) mesh.box(s * half(T.axle[0] + 0.55) * 1.012, line(T.axle[0] + 0.55) - 0.2, T.axle[0] + 0.5 + i * 0.06, 0.012, 0.13, 0.022, BLACK); // vents
    mesh.box(s * hw * 0.34, line(-L + 0.8) + 0.035, -L + 0.8, 0.22, 0.01, 0.05, BLACK); // hood vent
    mesh.box(s * hw * 0.74, 0.34, nose - 0.01, 0.24, 0.11, 0.03, BLACK); // intake with fog lamp
    mesh.box(s * hw * 0.74, 0.34, nose - 0.03, 0.09, 0.025, 0.01, DRL);
    mesh.box(s * W * 0.55, line(zs) + 0.012, zs - 0.08, 0.5, 0.012, 0.025, BLACK); // wipers
  }
  if (lod > 1) return mesh;
  const g = hw * 1.05;
  mesh.box(0, ny - 0.14, nose + 0.01, g, T.grille === 'closed' ? 0.03 : 0.17, 0.02, BLACK);
  if (T.grille === 'slats') for (let i = 0; i < 4; i++) mesh.box(0, ny - 0.2 + i * 0.04, nose - 0.01, g, 0.01, 0.012, CHROME);
  if (T.grille === 'bars') for (let i = -5; i <= 5; i++) mesh.box(i * g * 0.085, ny - 0.14, nose - 0.01, 0.028, 0.17, 0.012, ALU);
  if (T.grille === 'mesh' || T.grille === 'hex') for (let i = -6; i <= 6; i++) for (let j = 0; j < 3; j++) mesh.box(i * g * 0.072 + (T.grille === 'hex' && j % 2 ? 0.03 : 0), ny - 0.19 + j * 0.05, nose - 0.008, 0.035, 0.02, 0.008, CARBON);
  mesh.box(0, 0.21, -L + 0.06, hw * 1.9, 0.035, 0.24, CARBON); // splitter
  for (let i = -3; i <= 3; i++) mesh.box(i * tw * 0.2, 0.3, L - 0.05, 0.025, 0.14, 0.22, CARBON); // diffuser
  for (let i = 0; i < T.exhaust; i++) mesh.box((i % 2 ? 1 : -1) * tw * (0.5 + (i > 1 ? 0.17 : 0)), 0.38, back, 0.14, 0.08, 0.06, CHROME);
  mesh.box(0, ty - 0.2, back, 0.46, 0.11, 0.015, { c: [0.85, 0.85, 0.82], r: 0.6 }); // plate
  mesh.box(0, line(L - 0.35) + 0.04, L - 0.35, tw * 1.4, 0.008, 0.012, BLACK); // boot gap
  if (T.wing === 'high') { mesh.box(0, t + 0.24, L - 0.2, W * 1.8, 0.035, 0.28, CARBON); for (const s of [-0.55, 0.55]) mesh.box(s, t + 0.12, L - 0.2, 0.05, 0.22, 0.1, CARBON); }
  if (T.wing === 'lip') mesh.box(0, t + 0.06, L - 0.09, tw * 1.7, 0.05, 0.14, paint);
  if (T.wing === 'roof') mesh.box(0, T.roof + 0.03, rr + 0.1, W * 1.25, 0.04, 0.26, CARBON);
  return mesh;
}

/** Wheel centred on the origin, axle along x, outer face +x. design: [spokes, twist, spokes per group]. */
export function alloyWheel(radius, [spokes, twist, group], lod, width = 0.26) {
  const mesh = new Mesh(), seg = [36, 24, 10, 8][lod], w = width / 2;
  const P = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r];
  const band = (x0, r0, x1, r1, m, from = 0, count = seg) => { for (let i = from; i < from + count; i++) { const a = (i / seg) * 6.2832, b = ((i + 1) / seg) * 6.2832; mesh.quad(P(x0, r0, a), P(x0, r0, b), P(x1, r1, b), P(x1, r1, a), m); } };
  band(-w, radius * 0.68, -w, radius * 0.93, RUBBER); band(-w, radius * 0.93, -w * 0.7, radius, RUBBER);
  band(-w * 0.7, radius, w * 0.7, radius, RUBBER); band(w * 0.7, radius, w, radius * 0.93, RUBBER); band(w, radius * 0.93, w, radius * 0.69, RUBBER);
  band(w, radius * 0.69, w * 0.88, radius * 0.62, CHROME);
  band(w * 0.88, radius * 0.62, -w * 0.4, radius * 0.58, BLACK);
  band(-w * 0.05, radius * 0.52, -w * 0.05, 0, ALU); // brake disc
  if (lod < 2) {
    for (let i = 0; i < seg; i += 2) mesh.box(0, ...P(0, radius * 1.004, (i / seg) * 6.2832).slice(1), width * 0.62, 0.012, 0.012, BLACK); // tread
    band(w * 1.004, radius * 0.82, w * 1.004, radius * 0.8, BLACK); // sidewall ridge
    for (let i = 0; i < 10; i++) mesh.box(-w * 0.02, ...P(0, radius * 0.4, i * 0.628).slice(1), 0.006, 0.022, 0.022, BLACK); // drilled disc
  }
  for (let s = 0; s < spokes; s++) for (let g = 0; g < group; g++) {
    const a = (s / spokes) * 6.2832 + (g - (group - 1) / 2) * 0.16, hs = 0.07 / group + 0.02;
    mesh.quad(P(w * 0.9, 0.05, a - 0.25), P(w * 0.8, radius * 0.63, a + twist - hs), P(w * 0.8, radius * 0.63, a + twist + hs), P(w * 0.9, 0.05, a + 0.25), ALU);
  }
  band(w * 0.97, 0, w * 0.9, radius * 0.17, CHROME);
  if (lod < 2) for (let i = 0; i < 5; i++) mesh.box(w * 0.94, ...P(0, radius * 0.12, i * 1.2566).slice(1), 0.025, 0.022, 0.022, BLACK); // lug nuts
  return mesh;
}

const EDGES = [32, 80, 170];
/** Level of detail by camera distance, with 10% hysteresis so it does not flicker at a boundary. */
export function pickLod(previous, distance, finest = 1) {
  let lod = previous ?? finest;
  while (lod < 3 && distance > EDGES[lod] * 1.1) lod++;
  while (lod > finest && distance < EDGES[lod - 1] * 0.9) lod--;
  return lod;
}
