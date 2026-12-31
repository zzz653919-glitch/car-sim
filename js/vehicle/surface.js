// Road surface: dry, wet, heavy rain and puddles. The puddle noise is the same function the road shader draws.
import { clamp } from '../math.js';

const f = Math.fround, fract = (v) => f(v - Math.floor(v));
function hash(x, y) {
  let a = fract(f(x * f(0.1031))), b = fract(f(y * f(0.1031))), c = a;
  const k = f(33.33), d = f(f(f(a * f(b + k)) + f(b * f(c + k))) + f(c * f(a + k)));
  a = f(a + d); b = f(b + d); c = f(c + d);
  return fract(f(f(a + b) * c));
}
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let u = x - ix, v = y - iy;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const lo = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * u, hi = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * u;
  return lo + (hi - lo) * v;
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 0 (no standing water) .. 1 (full puddle) at world position (x, z). */
export function puddleAt(x, z, wet) {
  if (wet <= 0.12) return 0;
  const n = noise(x * 0.11, z * 0.11) * 0.6 + noise(x * 0.37 + 7, z * 0.37 + 7) * 0.28 + noise(x * 1.3, z * 1.3) * 0.12;
  const t = 0.76 + (0.45 - 0.76) * wet;
  return smooth(t, t + 0.05, n) * smooth(0.12, 0.45, wet);
}

/** Grip multiplier relative to dry asphalt. Fast tyres ride up on standing water (aquaplaning). */
export function surfaceGrip(wet, rain, puddle, speed) {
  const film = 1 - 0.3 * smooth(0.05, 0.9, wet) - 0.08 * rain;
  return film * (1 - puddle * (0.18 + 0.4 * clamp((speed - 22) / 40, 0, 1)));
}
