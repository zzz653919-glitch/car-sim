// Garage catalogue: every part changes geometry, physics or both. Credits come only from distance driven.
import { Mesh, K } from './geometry.js';
import { alloyWheel } from './fleet.js';
import { createCar, stepCar } from './physics.js';

// [name, price, unlock km, effects]
export const CATALOG = {
  engine: [['Standard', 0, 0, {}], ['Sport', 400, 1, { power: 1.15, vmax: 250 }], ['Electric', 900, 3, { power: 1.28, vmax: 260 }], ['Twin Motor', 1800, 8, { power: 1.45, vmax: 275 }], ['Hyper', 3500, 20, { power: 1.7, vmax: 300 }]],
  wheels: [['Standard', 0, 0, {}], ['Performance', 300, 1, { grip: 0.6 }], ['Carbon', 700, 3, { grip: 0.9, power: 1.03 }], ['Neon', 900, 4, { grip: 0.9 }], ['Magnetic', 1500, 5, { grip: 1.2, magWheel: 1 }], ['Magnetic II', 3200, 15, { grip: 1.6, magWheel: 2 }]],
  suspension: [['Standard', 0, 0, {}], ['Sport', 300, 1, { grip: 0.4, height: -0.03, roll: 0.7 }], ['Adaptive', 800, 3, { grip: 0.6, height: -0.02, roll: 0.5 }], ['Magnetic', 1600, 6, { grip: 0.7, roll: 0.35, magSusp: 1 }], ['Anti-Gravity', 3400, 18, { grip: 0.9, roll: 0.2, magSusp: 2 }]],
  brakes: [['Standard', 0, 0, {}], ['Sport', 300, 1, { brake: 1.12 }], ['Carbon Ceramic', 1000, 4, { brake: 1.25 }], ['Advanced', 2200, 10, { brake: 1.38 }]],
  spoiler: [['Wing', 0, 0, {}], ['None', 0, 0, { vmax: 3 }], ['Lip', 250, 1, { grip: 0.2 }], ['Twin Deck', 900, 5, { grip: 0.5, vmax: -4 }]],
  underglow: [['Off', 0, 0, {}], ['Cyan', 200, 0.5, {}], ['Magenta', 200, 0.5, {}], ['Amber', 200, 0.5, {}]],
};

export function normalize(g) {
  const out = { owned: {}, build: {}, ride: Math.min(3, Math.max(-3, g?.ride ?? 0)) };
  for (const [k, list] of Object.entries(CATALOG)) {
    out.owned[k] = [...new Set([0, ...(g?.owned?.[k] ?? []).filter((i) => list[i])])];
    out.build[k] = out.owned[k].includes(g?.build?.[k]) ? g.build[k] : 0;
  }
  return out;
}
export const credits = (g, metres) => Math.floor(500 + metres / 5) - Object.entries(g.owned).reduce((s, [k, ids]) => s + ids.reduce((a, i) => a + CATALOG[k][i][1], 0), 0);
export const status = (g, k, i, metres) => (g.build[k] === i ? 'installed' : g.owned[k].includes(i) ? 'owned' : metres < CATALOG[k][i][2] * 1000 ? 'locked' : credits(g, metres) < CATALOG[k][i][1] ? 'short' : 'buy');
export function install(g, k, i, metres) {
  const s = status(g, k, i, metres);
  if (s === 'locked' || s === 'short') return false;
  if (s === 'buy') g.owned[k].push(i);
  g.build[k] = i;
  return true;
}

export function tuneFor(g) {
  const t = { power: 1, vmax: 240, brake: 1, grip: 0, height: g.ride * 0.015, roll: 1, magWheel: 0, magSusp: 0 };
  for (const [k, i] of Object.entries(g.build)) for (const [key, v] of Object.entries(CATALOG[k][i][3])) {
    if (key === 'power' || key === 'brake' || key === 'roll') t[key] *= v;
    else if (key === 'vmax') t.vmax = v > 100 ? t.vmax + v - 240 : t.vmax + v;
    else t[key] += v;
  }
  t.magnetic = t.magWheel + t.magSusp > 0;
  t.capacity = 100 + 40 * (t.magWheel + t.magSusp);
  return t;
}

/** Measured with the real physics, so the garage comparison matches the road. */
export function bench(tune) {
  const car = createCar(), dt = 1 / 120;
  let t = 0, stop = 0;
  while (car.v < 100 / 3.6 && t < 30) { stepCar(car, { throttle: 1, tune }, dt); t += dt; }
  const from = car.distance;
  while (car.v > 0 && stop < 20) { stepCar(car, { brake: 1, tune }, dt); stop += dt; }
  return { sprint: t, braking: car.distance - from };
}

const glow = (c) => ({ c, r: 0.3, k: 20 });
const CYAN = glow([0.05, 0.85, 1]), VIOLET = glow([0.6, 0.15, 1]);
function ring(mesh, x, r0, r1, m, gaps = 0) {
  for (let i = 0; i < 24; i++) {
    if (gaps && i % gaps === 0) continue;
    const P = (j, r) => [x, Math.cos(j / 24 * 6.2832) * r, Math.sin(j / 24 * 6.2832) * r];
    mesh.quad(P(i, r0), P(i + 1, r0), P(i + 1, r1), P(i, r1), m);
  }
}
export function wheelParts(i, radius) {
  const designs = [[5, 0.2, 2], [10, 0, 1], [3, 0.5, 4], [6, 0, 2], [3, 0, 1], [4, 0.4, 1]];
  const wheel = alloyWheel(radius, designs[i], 0, 0.29);
  if (i === 2) wheel.data.forEach((v, j, d) => { if (j % 12 === 6 && v === 0.45) d.fill(0.03, j, j + 3); }); // carbon spokes
  if (i === 3) ring(wheel, 0.15, radius * 0.56, radius * 0.63, CYAN);
  let halo = null;
  if (i >= 4) { // magnetic: glowing core plus an outer ring that turns on its own
    ring(wheel, 0.155, 0.03, 0.09, i === 5 ? VIOLET : CYAN);
    halo = new Mesh();
    ring(halo, 0.165, radius * 0.66, radius * 0.74, CYAN, 4);
    if (i === 5) ring(halo, 0.175, radius * 0.42, radius * 0.48, VIOLET, 3);
  }
  return { wheel, halo };
}
export function spoilerMesh(i) {
  const mesh = new Mesh(), C = { c: [0.012, 0.014, 0.018], r: 0.3, m: 0.6 };
  const wing = (y, w, z) => { mesh.box(0, y, z, w, 0.035, 0.3, C); for (const x of [-0.6, 0.6]) mesh.box(x, (y + 0.86) / 2, z - 0.04, 0.05, y - 0.86, 0.12, C); };
  if (i === 0) wing(1.12, 2, 2.02);
  if (i === 2) mesh.box(0, 0.88, 2.2, 1.7, 0.06, 0.12, C);
  if (i === 3) { wing(1.06, 1.9, 1.95); wing(1.24, 2.06, 2.14); }
  return mesh;
}
export function underglowMesh(i) {
  const mesh = new Mesh(), m = glow([[0, 0, 0], [0.05, 0.85, 1], [1, 0.08, 0.6], [1, 0.45, 0.02]][i]);
  if (i) for (const s of [-1, 1]) { mesh.box(s * 0.95, 0.19, -0.05, 0.05, 0.025, 1.9, m); mesh.box(0, 0.19, s * 1.85, 1.4, 0.025, 0.05, m); }
  return mesh;
}
/** Magnetic suspension modules: coils between each wheel and the body. */
export function coilMesh() {
  const mesh = new Mesh();
  for (const x of [-0.72, 0.72]) for (const z of [-1.45, 1.3]) for (let i = 0; i < 3; i++) mesh.box(x, 0.3 + i * 0.09, z, 0.22, 0.025, 0.22, i % 2 ? VIOLET : CYAN);
  return mesh;
}
