// Procedural vehicles. Local space: +x right, +y up, -z forward, ground at y = 0.
import { Mesh, K } from './geometry.js';
import { lerp } from './math.js';

const PAINT = { c: [1, 1, 1], r: 0.22, m: 0.55, k: K.PAINT };
const GLASS = { c: [0.05, 0.08, 0.11], r: 0.04, m: 0.9, k: K.GLASS };
const BLACK = { c: [0.015, 0.015, 0.018], r: 0.6 };
const TRIM = { c: [0.05, 0.05, 0.055], r: 0.45 };
const RUBBER = { c: [0.022, 0.022, 0.024], r: 0.92 };
const CHROME = { c: [0.72, 0.74, 0.77], r: 0.18, m: 0.95 };
const HEAD = { c: [0.9, 0.93, 1], r: 0.1, m: 0.3, k: K.HEAD };
const TAIL = { c: [0.55, 0.01, 0.01], r: 0.2, m: 0.2, k: K.TAIL };
const PLATE = { c: [0.85, 0.85, 0.82], r: 0.6 };

/** The player's car: an original wedge-shaped supercar, 4.6 m long and 2.06 m wide. */
function superCar(mesh) {
  const CARBON = { c: [0.012, 0.014, 0.018], r: 0.3, m: 0.6 }, DRL = { c: [0.55, 0.95, 1], r: 0.2, k: K.NEON };
  const lamp = (k, c) => ({ c, r: 0.2, k });
  // z, half width, floor, shoulder, centre height: flat facets give the angular look
  const body = [[-2.3, 0.62, 0.2, 0.42, 0.44], [-1.9, 0.98, 0.2, 0.64, 0.6], [-1.45, 1.03, 0.66, 0.82, 0.68], [-1.0, 0.95, 0.22, 0.74, 0.74], [-0.2, 0.9, 0.22, 0.72, 0.78], [0.6, 0.93, 0.22, 0.8, 0.82], [1.3, 1.03, 0.67, 0.94, 0.86], [1.85, 1.02, 0.26, 0.9, 0.86], [2.25, 0.92, 0.34, 0.84, 0.8]];
  const rings = body.map(([z, w, f, s, c]) => [[0, f, z], [w * 0.9, f, z], [w, (f + s) / 2, z], [w * 0.92, s, z], [w * 0.55, c, z], [0, c + 0.02, z], [-w * 0.55, c, z], [-w * 0.92, s, z], [-w, (f + s) / 2, z], [-w * 0.9, f, z]]);
  mesh.loft(rings, (i, j) => (j === 0 || j === 9 ? CARBON : PAINT));
  mesh.cap(rings[0], CARBON); mesh.cap(rings[rings.length - 1], CARBON);
  const top = [[-0.95, 0.5, 0.74], [-0.15, 0.6, 1.2], [0.5, 0.58, 1.22], [1.55, 0.45, 0.9]];
  const cab = top.map(([z, w, y]) => [[w * 1.3, 0.72, z], [w, y, z], [0, y + 0.03, z], [-w, y, z], [-w * 1.3, 0.72, z]]);
  mesh.loft(cab, (i, j) => (j === 4 ? CARBON : i === 1 && (j === 1 || j === 2) ? CARBON : GLASS));
  for (const s of [-1, 1]) {
    mesh.box(s * 0.66, 0.55, -2.07, 0.42, 0.035, 0.05, HEAD);
    mesh.box(s * 0.66, 0.5, -2.1, 0.36, 0.014, 0.04, DRL);
    mesh.box(s * 0.9, 0.52, -2.0, 0.03, 0.14, 0.05, DRL);
    mesh.box(s * 0.55, 0.32, -2.31, 0.46, 0.16, 0.06, BLACK); // air intakes
    mesh.box(s * 0.955, 0.48, 0.55, 0.04, 0.26, 0.5, BLACK); // side scoops
    mesh.box(s * 0.975, 0.48, 0.4, 0.02, 0.02, 0.62, DRL);
    mesh.box(s * 0.96, 0.24, -0.1, 0.12, 0.08, 1.9, CARBON); // skirts
    mesh.box(s * 1.05, 0.9, -0.62, 0.2, 0.07, 0.13, PAINT); mesh.box(s * 0.93, 0.86, -0.6, 0.12, 0.03, 0.05, CARBON); // mirrors
    mesh.box(s * 0.42, 0.66, -1.6, 0.28, 0.012, 0.3, BLACK); // hood vents
    mesh.box(s * 0.52, 0.73, 2.265, 0.62, 0.035, 0.04, TAIL);
    mesh.box(s * 0.82, 0.66, 2.265, 0.04, 0.12, 0.04, TAIL);
    mesh.box(s * 0.22, 0.6, 2.265, 0.12, 0.03, 0.04, lamp(19, [0.5, 0.5, 0.5]));
    const turn = lamp(s < 0 ? 17 : 18, [0.3, 0.14, 0.01]);
    mesh.box(s * 0.88, 0.57, -2.0, 0.05, 0.05, 0.2, turn); mesh.box(s * 0.62, 0.66, 2.265, 0.34, 0.03, 0.04, turn); mesh.box(s * 1.155, 0.9, -0.62, 0.015, 0.025, 0.11, turn);
    mesh.box(s * 0.6, 0.98, 1.98, 0.05, 0.24, 0.12, CARBON); // wing struts
    for (const x of [0.32, 0.46]) mesh.box(s * x, 0.46, 2.28, 0.1, 0.08, 0.07, CHROME);
    for (const z of [-1.45, 1.3]) mesh.box(s * 0.91, 0.46, z + 0.15, 0.06, 0.12, 0.17, { c: [0.02, 0.6, 0.75], r: 0.3, m: 0.5 }); // calipers
  }
  mesh.box(0, 1.12, 2.02, 2.0, 0.035, 0.3, CARBON); // wing
  mesh.box(0, 0.2, -2.24, 1.9, 0.04, 0.3, CARBON); // splitter
  for (let i = -3; i <= 3; i++) mesh.box(i * 0.2, 0.3, 2.14, 0.025, 0.18, 0.3, CARBON); // diffuser
  for (let i = 0; i < 5; i++) mesh.box(0, 0.875, 1.62 + i * 0.09, 0.6, 0.014, 0.035, BLACK); // engine louvres
  mesh.box(0, 0.54, 2.27, 0.44, 0.1, 0.02, PLATE);
}

function boxVehicle(mesh, kind) {
  if (kind === 'truck') {
    const BOX = { c: [0.75, 0.76, 0.78], r: 0.6, m: 0.1 };
    mesh.box(0, 1.85, -2.9, 2.42, 2.5, 1.9, PAINT);
    mesh.box(0, 2.3, -3.86, 2.2, 0.95, 0.03, GLASS);
    for (const x of [-1.215, 1.215]) mesh.box(x, 2.3, -3.2, 0.02, 0.8, 0.9, GLASS);
    mesh.box(0, 2.35, 1.0, 2.5, 2.9, 5.6, BOX);
    mesh.box(0, 0.78, 0, 1.7, 0.3, 7.4, TRIM);
    for (const x of [-0.85, 0.85]) {
      mesh.box(x, 1.05, -3.9, 0.36, 0.18, 0.05, HEAD);
      mesh.box(x, 0.95, 3.82, 0.36, 0.16, 0.05, TAIL);
    }
    mesh.box(0, 0.75, -3.8, 2.4, 0.3, 0.2, TRIM);
    mesh.box(0, 0.6, 3.75, 2.3, 0.14, 0.12, TRIM);
  } else { // bus
    mesh.box(0, 1.78, 0, 2.5, 2.66, 10.4, PAINT);
    for (const x of [-1.26, 1.26]) for (let z = -4.2; z < 4.5; z += 1.25) mesh.box(x, 2.2, z, 0.02, 0.95, 1.08, GLASS);
    mesh.box(0, 2.05, -5.21, 2.3, 1.45, 0.03, GLASS);
    mesh.box(0, 2.3, 5.21, 2.1, 0.8, 0.03, GLASS);
    mesh.box(0, 3.16, 0.5, 1.9, 0.14, 5, TRIM);
    for (const x of [-0.95, 0.95]) {
      mesh.box(x, 0.8, -5.22, 0.36, 0.17, 0.04, HEAD);
      mesh.box(x, 0.95, 5.22, 0.24, 0.45, 0.04, TAIL);
    }
  }
}

/** A wheel centred on the origin, axle along x, outer face towards +x. */
export function wheelMesh(radius, width = 0.25) {
  const mesh = new Mesh(), seg = 32, w = width / 2;
  const profile = [[-w, radius * 0.68], [-w, radius * 0.9], [-w * 0.75, radius * 0.99], [-w * 0.3, radius], [-w * 0.22, radius * 0.975], [-w * 0.12, radius], [w * 0.12, radius], [w * 0.22, radius * 0.975], [w * 0.3, radius], [w * 0.75, radius * 0.99], [w, radius * 0.9], [w, radius * 0.68]];
  const P = (x, r, i) => { const a = (i / seg) * Math.PI * 2; return [x, Math.cos(a) * r, Math.sin(a) * r]; };
  const band = (x0, r0, x1, r1, m) => { for (let i = 0; i < seg; i++) mesh.quad(P(x0, r0, i), P(x0, r0, i + 1), P(x1, r1, i + 1), P(x1, r1, i), m); };
  for (let i = 1; i < profile.length; i++) band(...profile[i - 1], ...profile[i], RUBBER);
  band(w, radius * 0.68, w * 0.9, radius * 0.63, CHROME); // rim lip
  band(w * 0.9, radius * 0.63, -w * 0.4, radius * 0.6, TRIM); // barrel
  band(-w * 0.1, radius * 0.5, -w * 0.1, 0, { c: [0.25, 0.25, 0.26], r: 0.4, m: 0.8 }); // brake disc
  band(-w, radius * 0.68, -w * 0.5, 0, BLACK);
  for (let s = 0; s < 10; s++) { // five twin spokes
    const a = (Math.floor(s / 2) / 5) * Math.PI * 2 + (s % 2 ? 0.17 : -0.17);
    const Q = (x, r, off) => [x, Math.cos(a + off) * r, Math.sin(a + off) * r];
    mesh.quad(Q(w * 0.9, 0.05, -0.3), Q(w * 0.78, radius * 0.64, -0.055), Q(w * 0.78, radius * 0.64, 0.055), Q(w * 0.9, 0.05, 0.3), CHROME);
  }
  band(w * 0.96, 0, w * 0.9, radius * 0.17, CHROME);
  return mesh;
}

export function vehicleModel(kind) {
  const mesh = new Mesh();
  if (kind === 'player') {
    superCar(mesh);
    for (const x of [-0.5, -0.36, -0.22]) mesh.box(x, 0.56, -0.62, 0.07, 0.11, 0.03, CHROME); // pedals
    return { mesh, length: 4.6, width: 2.06, wheelR: 0.36, wheels: [[-0.9, -1.45, 1], [0.9, -1.45, 1], [-0.9, 1.3, 0], [0.9, 1.3, 0]] };
  }
  boxVehicle(mesh, kind);
  const axles = kind === 'truck' ? [[-3.0, 1], [1.9, 0], [3.0, 0]] : [[-3.6, 1], [3.3, 0]];
  return {
    mesh, length: kind === 'truck' ? 7.8 : 10.4, width: 2.5, wheelR: 0.5,
    wheels: axles.flatMap(([z, f]) => [[-1.08, z, f], [1.08, z, f]]),
  };
}

/** First-person interior: hood, cowl, pillars, roof edge. Same local space as the cars. */
export function cockpitMesh() {
  const mesh = new Mesh();
  const DASH = { c: [0.022, 0.024, 0.03], r: 0.75 }, SOFT = { c: [0.05, 0.052, 0.06], r: 0.55 };
  const GLOW = { c: [0.05, 0.85, 1], r: 0.4, k: K.NEON };
  mesh.quad([-0.9, 0.93, -0.75], [0.9, 0.93, -0.75], [0.68, 0.76, -2.3], [-0.68, 0.76, -2.3], PAINT); // hood
  mesh.quad([-0.3, 0.945, -0.8], [0.3, 0.945, -0.8], [0.22, 0.78, -2.28], [-0.22, 0.78, -2.28], PAINT);
  mesh.box(0, 0.93, -0.62, 1.84, 0.12, 0.34, DASH);
  mesh.box(0, 0.7, -0.45, 1.84, 0.4, 0.12, DASH);
  mesh.box(0, 0.992, -0.5, 1.6, 0.008, 0.012, GLOW);
  mesh.box(-0.36, 1.015, -0.6, 0.42, 0.06, 0.16, SOFT); // binnacle hood
  for (const x of [-1, 1]) {
    mesh.quad([x * 0.93, 0.95, -0.72], [x * 0.85, 0.95, -0.72], [x * 0.68, 1.62, 0.05], [x * 0.76, 1.62, 0.05], DASH); // A pillar
    mesh.box(x * 0.93, 0.7, 0.3, 0.06, 0.52, 2.1, DASH); // door
  }
  mesh.box(0, 1.66, 0.22, 1.6, 0.07, 0.36, DASH); // roof header
  mesh.box(0.02, 1.53, 0.0, 0.26, 0.08, 0.04, SOFT); // mirror
  mesh.box(0.08, 0.66, 0.15, 0.3, 0.18, 1.1, SOFT); // centre console
  mesh.box(0.08, 0.99, -0.53, 0.3, 0.08, 0.02, { c: [0.005, 0.05, 0.08], r: 0.1, k: K.NEON }); // centre screen
  for (let i = 0; i < 4; i++) mesh.box(0.08, 0.76, -0.1 + i * 0.16, 0.14, 0.012, 0.05, GLOW);
  for (const x of [-0.42, 0.46]) { mesh.box(x, 0.55, 0.42, 0.46, 0.12, 0.5, SOFT); mesh.box(x, 0.92, 0.72, 0.46, 0.7, 0.14, SOFT); mesh.box(x, 1.36, 0.75, 0.22, 0.16, 0.09, DASH); } // seats
  for (const x of [-0.89, 0.89]) mesh.box(x, 0.9, 0.1, 0.012, 0.012, 1.5, GLOW); // ambient strips
  return mesh;
}

export function steeringWheelMesh() {
  const mesh = new Mesh(), m = { c: [0.015, 0.015, 0.018], r: 0.5 }, seg = 28;
  const P = (a, r, z) => [Math.sin(a) * r, Math.cos(a) * r, z];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    mesh.quad(P(a, 0.19, 0.012), P(b, 0.19, 0.012), P(b, 0.155, 0.012), P(a, 0.155, 0.012), m);
    mesh.quad(P(a, 0.19, -0.02), P(b, 0.19, -0.02), P(b, 0.19, 0.012), P(a, 0.19, 0.012), m);
  }
  mesh.box(0, 0, 0, 0.34, 0.035, 0.02, m);
  mesh.box(0, -0.085, 0, 0.035, 0.17, 0.02, m);
  mesh.box(0, 0, 0.012, 0.1, 0.075, 0.012, m);
  return mesh;
}
