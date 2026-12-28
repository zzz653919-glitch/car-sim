// The city is an endless grid in "plan space" (u = east, v = north), bent by a gentle warp
// so that streets curve. Everything is a pure function of the seed, so it never needs storing.
import { clamp } from './math.js';

export const B = 160;            // block size, metres
export const LANE = 3.5;
export const DECK = 9, TUNNEL = -7;
const AMP = 16, LU = 190, LV = 170;

const mod = (a, n) => ((a % n) + n) % n;
export function hash(...n) {
  let h = 2166136261;
  for (const x of n) { h = Math.imul(h ^ (x | 0), 16777619); h ^= h >>> 13; }
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const seedFrom = (text) => [...String(text)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

const smooth = (t) => t * t * (3 - 2 * t);
export const lanesOf = (line) => (mod(line, 4) === 0 ? 3 : mod(line, 2) === 0 ? 2 : 1);
export const halfOf = (line) => lanesOf(line) * LANE + 0.8;
export const isSpecial = (line) => mod(line, 8) === 4;
/** axis 'u': road running east-west (constant v). axis 'v': road running north-south. */
export const other = (axis) => (axis === 'u' ? 'v' : 'u');

export function createCity(seed = 'neon') {
  const S = seedFrom(seed);
  const px = hash(S, 1) * 6.28, py = hash(S, 2) * 6.28;
  const x0 = AMP * Math.sin(px), v0 = AMP * Math.sin(py);
  const warpX = (u, v) => u + AMP * Math.sin(v / LU + px) - x0;
  const warpV = (u, v) => v + AMP * Math.sin(u / LV + py) - v0;

  /** plan -> world [x, z]. North is -z. */
  const warp = (u, v) => [warpX(u, v), -warpV(u, v)];
  function unwarp(x, z) {
    let u = x, v = -z;
    for (let i = 0; i < 6; i++) { u = x - (warpX(0, v)); v = -z - (warpV(u, 0)); }
    return [u, v];
  }
  /** Partial derivatives used to bend directions and object frames. */
  const jacobian = (u, v) => ({ xv: (AMP / LU) * Math.cos(v / LU + px), vu: (AMP / LV) * Math.cos(u / LV + py) });
  /** World heading (0 = north, clockwise) of a plan-space direction. */
  function headingOf(du, dv, u, v) {
    const j = jacobian(u, v);
    return Math.atan2(du + j.xv * dv, dv + j.vu * du);
  }

  /** Road height at distance p along a line: expressways rise, tunnel lines dive. */
  function height(axis, line, p) {
    if (!isSpecial(line)) return 0;
    const q = mod(p / B, 8), H = axis === 'u' ? DECK : TUNNEL, m = 0.125;
    if (q <= 1 + m || q >= 7 - m) return 0;
    if (q < 2 - m) return H * smooth((q - 1 - m) / (1 - 2 * m));
    if (q <= 6 + m) return H;
    return H * smooth((7 - m - q) / (1 - 2 * m));
  }
  const separated = (axis, line, k) => isSpecial(line) && mod(k, 8) >= 2 && mod(k, 8) <= 6;

  /** Is there a road on `line` between node k and node k+1? */
  function hasEdge(axis, line, k) {
    if (mod(line, 2) === 0) return true; // through roads keep the whole network connected
    // An odd line meets one 2x2 block group per segment; each group may drop one inner edge.
    const i = axis === 'u' ? k : line, j = axis === 'u' ? line : k;
    const a = Math.floor(i / 2), b = Math.floor(j / 2);
    if (hash(S, 3, a, b) > 0.6) return true;
    const pick = Math.floor(hash(S, 4, a, b) * 4); // 0 west, 1 east, 2 south, 3 north of the centre node
    const inner = axis === 'u' ? (k === 2 * a ? 0 : 1) : (k === 2 * b ? 2 : 3);
    if (pick !== inner) return true;
    const far = pick === 0 ? 2 * a : pick === 1 ? 2 * a + 2 : pick === 2 ? 2 * b : 2 * b + 2;
    return isSpecial(far); // never leave a stub under an expressway or over a tunnel
  }

  /** A node joins two roads only when neither passes over or under it. */
  function node(i, j) {
    const sepU = separated('u', j, i), sepV = separated('v', i, j);
    const w = hasEdge('u', j, i - 1), e = hasEdge('u', j, i), s = hasEdge('v', i, j - 1), n = hasEdge('v', i, j);
    const junction = !sepU && !sepV && (w || e) && (s || n);
    return { w, e, s, n, sepU, sepV, junction, arms: w + e + s + n };
  }

  /** Drivable rectangle for one road segment, in plan space. */
  function segment(axis, line, k) {
    const at = (n) => (axis === 'u' ? node(n, line) : node(line, n));
    const ext = (n) => (at(n).junction ? halfOf(n) : 2);
    const a = k * B - ext(k), b = (k + 1) * B + ext(k + 1), c = line * B, w = halfOf(line);
    return { axis, line, a, b, lo: c - w, hi: c + w };
  }

  /**
   * Keep a circle of radius r on the road surface nearest to height y.
   * Returns the corrected position, the surface height and whether a wall was touched.
   */
  function constrain(u, v, y = 0, r = 1) {
    const i0 = Math.floor(u / B), j0 = Math.floor(v / B);
    let best = null;
    const test = (axis, line, k) => {
      if (!hasEdge(axis, line, k)) return;
      const s = segment(axis, line, k), along = axis === 'u' ? u : v, across = axis === 'u' ? v : u;
      const p = clamp(along, s.a + r, s.b - r), q = clamp(across, s.lo + r, s.hi - r);
      const h = height(axis, line, p), d = Math.hypot(p - along, q - across);
      const score = d + (Math.abs(h - y) > 2.5 ? 1e4 : 0);
      if (!best || score < best.score) best = { score, d, u: axis === 'u' ? p : q, v: axis === 'u' ? q : p, y: h, axis, line };
    };
    for (let k = -1; k <= 1; k++) for (let n = 0; n <= 1; n++) { test('u', j0 + n, i0 + k); test('v', i0 + n, j0 + k); }
    best.hit = best.d > 0.001;
    return best;
  }

  const KINDS = ['downtown', 'commercial', 'residential', 'industrial'];
  function district(i, j) {
    if (Math.abs(i) <= 2 && Math.abs(j) <= 1) return 'downtown';
    const a = Math.floor((i + Math.floor(hash(S, 5, j) * 2)) / 4), b = Math.floor((j + Math.floor(hash(S, 6, i) * 2)) / 4);
    return KINDS[Math.floor(hash(S, 7, a, b) * 4)];
  }

  return { seed, S, warp, unwarp, jacobian, headingOf, height, separated, hasEdge, node, constrain, district };
}

export const DISTRICT_NAMES = { downtown: 'Downtown', commercial: 'Commercial Zone', residential: 'Residential Zone', industrial: 'Industrial Zone' };
