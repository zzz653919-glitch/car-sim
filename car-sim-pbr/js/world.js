// Procedural road scenery, built in chunks. Vertex z is relative to the chunk origin.
import { Mesh, K } from './geometry.js';
import { ROAD, centerX } from './config.js';
import { rng } from './math.js';

const ASPHALT = { c: [0.06, 0.062, 0.068], r: 0.82, k: K.ASPHALT };
const SHOULDER = { c: [0.09, 0.09, 0.092], r: 0.9, k: K.ASPHALT };
const GRASS = { c: [0.075, 0.16, 0.04], r: 1, k: K.GRASS };
const WHITE = { c: [0.72, 0.72, 0.68], r: 0.55 };
const YELLOW = { c: [0.75, 0.48, 0.03], r: 0.55 };
const STEEL = { c: [0.42, 0.45, 0.48], r: 0.35, m: 0.8 };
const BARK = { c: [0.09, 0.05, 0.025], r: 1 };
const LAMP = { c: [1, 0.82, 0.5], r: 0.4, k: K.LAMP };
const WALLS = [[0.45, 0.36, 0.28], [0.55, 0.53, 0.5], [0.3, 0.13, 0.09], [0.18, 0.24, 0.3], [0.62, 0.55, 0.4]];

export function buildChunk(index) {
  const L = ROAD.chunk, s0 = index * L, r = rng(index + 100000);
  const ground = new Mesh(), marks = new Mesh(), props = new Mesh();
  const P = (s, d, y) => [centerX(s) + d, y, -(s - s0)];
  const strip = (mesh, a, b, d0, d1, y, m) => mesh.quad(P(a, d0, y), P(a, d1, y), P(b, d1, y), P(b, d0, y), m);

  for (let i = 0; i < 20; i++) {
    const a = s0 + i * 5, b = a + 5.02;
    strip(ground, a, b, -5.6, 5.6, 0, ASPHALT);
    strip(ground, a, b, -7.8, -5.6, 0, SHOULDER);
    strip(ground, a, b, 5.6, 7.8, 0, SHOULDER);
    strip(ground, a, b, -28, -7.8, -0.03, GRASS);
    strip(ground, a, b, 7.8, 28, -0.03, GRASS);
    strip(ground, a, b, -220, -28, -0.04, GRASS);
    strip(ground, a, b, 28, 220, -0.04, GRASS);
    strip(marks, a, b, -5.55, -5.37, 0.006, YELLOW);
    strip(marks, a, b, 5.37, 5.55, 0.006, WHITE);
  }
  for (let s = s0; s < s0 + L - 1; s += 12.5) for (const d of [-1.8, 1.8]) strip(marks, s, s + 4, d - 0.075, d + 0.075, 0.007, WHITE);

  for (const side of [-1, 1]) { // guard rails
    for (let i = 0; i < 25; i++) {
      const a = s0 + i * 4, b = a + 4.02, d = side * 8.15;
      props.quad(P(a, d, 0.48), P(b, d, 0.48), P(b, d, 0.8), P(a, d, 0.8), STEEL);
      props.box(centerX(a) + d + side * 0.06, 0.4, -(a - s0), 0.08, 0.8, 0.12, STEEL);
      props.box(centerX(a) + d - side * 0.02, 0.66, -(a - s0), 0.03, 0.08, 0.1, LAMP);
    }
  }
  for (let s = s0 + 25; s < s0 + L; s += 50) { // street lamps, alternating sides
    const side = Math.floor(s / 50) % 2 ? 1 : -1, x = centerX(s) + side * 9.2, z = -(s - s0);
    props.cone(x, 0, z, 0.13, 0.09, 8, 8, STEEL);
    props.box(x - side * 1.1, 8, z, 2.3, 0.1, 0.12, STEEL);
    props.box(x - side * 2.2, 7.92, z, 0.6, 0.12, 0.32, LAMP);
  }

  const town = ((index % 14) + 14) % 14 >= 9; // countryside, then a stretch of town
  for (const side of [-1, 1]) {
    if (town) {
      for (let s = s0 + 6; s < s0 + L - 12; s += 24) {
        const w = 9 + r() * 7, h = 6 + r() * r() * 28, len = 12 + r() * 8, d = side * (19 + r() * 9 + w / 2);
        const x = centerX(s + len / 2) + d, z = -(s + len / 2 - s0), c = WALLS[Math.floor(r() * WALLS.length)];
        props.box(x, h / 2, z, w, h, len, { c, r: 0.85 });
        props.box(x, h + 0.2, z, w + 0.4, 0.4, len + 0.4, { c: [0.1, 0.1, 0.11], r: 0.8 });
        const face = x - side * (w / 2 + 0.03);
        for (let y = 2; y < h - 1.2; y += 3) {
          for (let k = -len / 2 + 1.6; k < len / 2 - 1; k += 2.6) props.box(face, y, z + k, 0.04, 1.5, 1.3, { c: [0.05, 0.08, 0.12], r: 0.08, m: 0.85, k: r() > 0.45 ? K.WINDOW : K.PLAIN });
          for (let k = -w / 2 + 1.6; k < w / 2 - 1; k += 2.6) props.box(x + k, y, z + len / 2 + 0.03, 1.3, 1.5, 0.04, { c: [0.05, 0.08, 0.12], r: 0.08, m: 0.85, k: r() > 0.5 ? K.WINDOW : K.PLAIN });
        }
      }
    }
    const trees = town ? 6 : 34;
    for (let i = 0; i < trees; i++) {
      const s = s0 + r() * L, d = side * (11 + (town ? r() * 4 : r() * r() * 75)), x = centerX(s) + d, z = -(s - s0);
      const h = 4 + r() * 5, g = 0.75 + r() * 0.5;
      props.cone(x, 0, z, 0.22, 0.14, h * 0.4, 6, BARK);
      if (r() > 0.5) {
        const leaf = { c: [0.025 * g, 0.1 * g, 0.04 * g], r: 1 };
        for (let t = 0; t < 3; t++) props.cone(x, h * (0.28 + t * 0.22), z, h * (0.27 - t * 0.06), 0, h * 0.4, 8, leaf);
      } else {
        const leaf = { c: [0.07 * g, 0.16 * g, 0.025 * g], r: 1 };
        props.blob(x, h * 0.65, z, h * 0.24, h * 0.3, 8, leaf);
        props.blob(x + h * 0.1, h * 0.55, z + h * 0.08, h * 0.18, h * 0.2, 7, leaf);
      }
    }
    // distant hills
    for (let i = 0; i < 2; i++) {
      const s = s0 + r() * L, rad = 45 + r() * 50;
      props.cone(centerX(s) + side * (150 + r() * 80), -2, -(s - s0), rad, rad * 0.15, 14 + r() * 28, 12, { c: [0.05, 0.11, 0.06], r: 1 });
    }
  }
  return { index, origin: s0, ground, marks, props };
}
