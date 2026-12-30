// Flying drones over the street: four distinct airframes, smooth flight, separation and delivery stops.
import { Mesh, K } from './geometry.js';
import { chain, translate, scale, rotX, rotY, rotZ, clamp, rng } from './math.js';

const METAL = { c: [0.2, 0.22, 0.26], r: 0.3, m: 0.9 }, DARK = { c: [0.03, 0.035, 0.045], r: 0.4, m: 0.7 }, HULL = { c: [0.55, 0.4, 0.08], r: 0.35, m: 0.6 };
const led = (c) => ({ c, r: 0.2, k: K.NEON }), RED = led([1, 0.04, 0.06]), GREEN = led([0.05, 1, 0.3]), BLUE = led([0.08, 0.3, 1]), WHITE = led([0.8, 0.9, 1]), CYAN = led([0.05, 0.85, 1]);

export const DRONES = {
  civilian: { speed: 11, size: 1.4, rotors: [[-0.6, -0.5], [0.6, -0.5], [-0.6, 0.5], [0.6, 0.5]], rotor: 0.36 },
  delivery: { speed: 8, size: 2.2, rotors: [[-1, -0.6], [1, -0.6], [-1.15, 0.1], [1.15, 0.1], [-1, 0.8], [1, 0.8]], rotor: 0.4 },
  security: { speed: 5, size: 2, rotors: [[-0.95, 0.35], [0.95, 0.35], [0, -0.85]], rotor: 0.42 },
  heavy: { speed: 4, size: 4.4, rotors: [[-1.9, -1.2], [1.9, -1.2], [-1.9, 1.4], [1.9, 1.4]], rotor: 0.85 },
};
export function droneMesh(type) {
  const mesh = new Mesh(), D = DRONES[type];
  const box = (x, y, z, w, h, d, m) => mesh.box(x, y, z, w, h, d, m);
  for (const [x, z] of D.rotors) { // arm, motor pod and navigation light for every rotor
    box(x / 2, 0, z / 2, Math.abs(x) + 0.08, 0.07, 0.09, DARK); box(x, 0, z / 2, 0.09, 0.07, Math.abs(z), DARK);
    box(x, 0.03, z, D.rotor * 0.45, 0.16, D.rotor * 0.45, METAL); box(x, -0.09, z, 0.07, 0.05, 0.07, x < 0 ? RED : GREEN);
  }
  if (type === 'civilian') { box(0, 0.04, 0, 0.5, 0.24, 0.7, METAL); box(0, 0.19, -0.05, 0.32, 0.1, 0.38, DARK); box(0, -0.02, -0.38, 0.16, 0.14, 0.08, CYAN); }
  if (type === 'delivery') {
    box(0, 0.08, 0, 0.8, 0.26, 1.3, METAL);
    for (const s of [-1, 1]) { box(s * 0.34, -0.28, 0, 0.05, 0.5, 0.08, DARK); box(s * 0.41, 0.1, 0, 0.04, 0.05, 1.1, CYAN); }
    box(0, -0.62, 0, 0.72, 0.5, 0.72, HULL); box(0, -0.62, -0.37, 0.3, 0.12, 0.02, WHITE); box(0, -0.36, 0, 0.76, 0.04, 0.12, DARK);
  }
  if (type === 'security') {
    for (let i = 0; i < 5; i++) box(0, 0.05 - i * 0.012, -0.7 + i * 0.3, 0.35 + i * 0.34, 0.16, 0.3, i % 2 ? DARK : METAL);
    box(0, -0.12, -0.5, 0.3, 0.2, 0.3, DARK); box(0, -0.13, -0.67, 0.14, 0.1, 0.05, RED);
    box(-0.55, 0.14, 0.35, 0.22, 0.07, 0.12, BLUE); box(0.55, 0.14, 0.35, 0.22, 0.07, 0.12, RED); box(0.25, 0.3, 0.45, 0.02, 0.4, 0.02, METAL);
  }
  if (type === 'heavy') {
    box(0, 0.1, 0, 1.9, 0.8, 3.8, HULL); box(0, 0.65, -0.5, 1.3, 0.4, 1.7, DARK); box(0, 0.25, -1.96, 1.2, 0.34, 0.1, CYAN);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) box(s * 0.98, 0.1, -1.4 + i * 0.5, 0.08, 0.6, 0.22, METAL);
      box(s * 0.97, -0.2, 0, 0.05, 0.07, 3.5, WHITE); box(s * 0.6, -0.55, 0, 0.12, 0.12, 2.8, DARK); box(s * 0.5, 0.2, 1.96, 0.45, 0.35, 0.1, RED);
    }
  }
  return mesh;
}
export function rotorMesh(radius) {
  const mesh = new Mesh();
  mesh.box(0, 0, 0, radius * 2, 0.012, 0.07, METAL); mesh.box(0, 0, 0, 0.07, 0.012, radius * 2, METAL);
  for (const x of [-radius, radius]) mesh.box(x, 0, 0, 0.09, 0.02, 0.09, CYAN);
  return mesh;
}

const X_LIMIT = 10, PAD = 9.6;
/** Positions are road coordinates: x across, y up, v along the street. */
export function createDrones(count, player, seed = 3) {
  const r = rng(seed), types = ['civilian', 'civilian', 'delivery', 'security', 'civilian', 'delivery', 'security', 'heavy'];
  const drones = Array.from({ length: count }, (_, i) => {
    const type = types[i % types.length];
    const d = { type, alt: 5.8 + i * 0.7, x: (r() * 2 - 1) * 8, v: player - 60 + (i / count) * 300 + r() * 8,
      dir: i % 3 === 0 ? -1 : 1, phase: r() * 9, vx: 0, vy: 0, vv: 0, yaw: 0, stop: 4 + r() * 12, hover: 0, pad: null };
    d.y = d.alt; d.vv = d.dir * DRONES[type].speed;
    return d;
  });
  return { drones, time: 0 };
}

export function stepDrones(world, player, dt) {
  world.time += dt;
  const ease = 1 - Math.exp(-1.2 * dt);
  for (const d of world.drones) {
    const T = DRONES[d.type];
    let x = Math.sin(world.time * 0.17 + d.phase) * (d.type === 'security' ? 3 : 7.5), y = d.alt + Math.sin(world.time * 0.5 + d.phase) * 0.3, speed = d.dir * T.speed;
    if (d.type === 'delivery') {
      if (!d.pad && (d.stop -= dt) <= 0) d.pad = { x: Math.sign(d.x || 1) * PAD, v: d.v + d.dir * 45 };
      if (d.pad) { // fly to a roadside pad, set down, wait, climb back
        const ahead = d.pad.v - d.v, near = Math.abs(ahead) < 3 && Math.abs(d.pad.x - d.x) < 2;
        x = d.pad.x; y = Math.abs(ahead) < 14 ? 3.8 : d.alt; speed = clamp(ahead * 0.5, -T.speed, T.speed);
        if (near && d.y < 4.8 && (d.hover += dt) > 5) { d.pad = null; d.hover = 0; d.stop = 18; }
      }
    }
    let ax = clamp((x - d.x) * 0.6, -4, 4), ay = clamp((y - d.y) * 0.8, -3, 3), av = speed;
    for (const o of world.drones) { // keep clear of each other
      if (o === d) continue;
      const dx = d.x - o.x, dy = d.y - o.y, dv = d.v - o.v, gap = Math.hypot(dx, dy, dv), safe = (T.size + DRONES[o.type].size) * 0.75 + 2;
      if (gap < safe) { const push = ((safe - gap) / safe) * 24; ax += (dx / (gap || 1)) * push; ay += (dy >= 0 ? 1 : -1) * push; av += (dv >= 0 ? 1 : -1) * push; }
    }
    d.vx += (ax - d.vx) * ease; d.vy += (ay - d.vy) * ease; d.vv += (av - d.vv) * ease;
    d.x = clamp(d.x + d.vx * dt, -X_LIMIT, X_LIMIT); d.y = clamp(d.y + d.vy * dt, 3.4, 40); d.v += d.vv * dt;
    const heading = Math.atan2(d.vx, Math.abs(d.vv) < 0.5 ? d.dir : d.vv);
    d.yaw += Math.atan2(Math.sin(heading - d.yaw), Math.cos(heading - d.yaw)) * (1 - Math.exp(-2 * dt));
    // recycle far out in the haze, never next to the player
    if (d.v - player < -130) { d.v += 390; d.pad = null; }
    if (d.v - player > 270) { d.v -= 390; d.pad = null; }
  }
}

/** Render items; rotors are skipped on far drones. */
export function droneItems(world, models, origin, player) {
  const items = [];
  for (const d of world.drones) {
    const far = Math.abs(d.v - player), m = models[d.type], D = DRONES[d.type];
    if (far > 260) continue;
    const body = chain(translate(d.x - origin[0], d.y, -d.v - origin[1]), scale(...Array(3).fill(d.type === 'heavy' ? 1.4 : 2.2)), rotY(-d.yaw), rotX(-clamp(Math.abs(d.vv) * 0.012, 0, 0.16)), rotZ(clamp(-d.vx * 0.06, -0.25, 0.25)));
    items.push({ geo: m.body, model: body, noShadow: far > 60 });
    if (far < 90) D.rotors.forEach(([x, z], i) => items.push({ geo: m.rotor, model: chain(body, translate(x, 0.14, z), rotY(world.time * (i % 2 ? 37 : -37))), noShadow: true }));
  }
  return items;
}
