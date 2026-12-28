// One endless straight street running north (+v). Everything derives from the seed.
import { clamp } from './math.js';

export const B = 160, LANE = 3.5, LANES = 6, HALF = (LANES / 2) * LANE + 0.8;
const mod = (a, n) => ((a % n) + n) % n;
export function hash(...n) {
  let h = 2166136261;
  for (const x of n) { h = Math.imul(h ^ (x | 0), 16777619); h ^= h >>> 13; }
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const seedFrom = (text) => [...String(text)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

export const lanesOf = () => LANES / 2;
export const halfOf = () => HALF;
export const laneCenter = (lane) => (lane - (LANES - 1) / 2) * LANE;

export function createCity(seed = 'neon') {
  const S = seedFrom(seed), KINDS = ['downtown', 'commercial', 'residential'];
  const warp = (u, v) => [u, -v], unwarp = (x, z) => [x, -z];
  const jacobian = () => ({ xv: 0, vu: 0 }), headingOf = (du, dv) => Math.atan2(du, dv), height = () => 0;
  const hasEdge = (axis, line) => axis === 'v' && line === 0;
  const node = () => ({ junction: false, arms: 0 });
  function constrain(u, v, y = 0, r = 1) {
    const q = clamp(u, r - HALF, HALF - r);
    return { u: q, v, y: 0, d: Math.abs(q - u), hit: Math.abs(q - u) > 0.001, axis: 'v', line: 0 };
  }
  const district = (i, j) => (Math.abs(j) <= 1 ? 'downtown' : KINDS[Math.floor(hash(S, 7, Math.floor(j / 3)) * 3)]);
  return { seed, S, warp, unwarp, jacobian, headingOf, height, hasEdge, node, constrain, district };
}
