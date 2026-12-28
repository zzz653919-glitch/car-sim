// Builds one city chunk: a road mesh plus instance lists. Chunk (i, j) owns node (i, j),
// the roads leading east and north from it, and the block to its north-east.
import { Mesh, K } from './geometry.js';
import { B, LANE, halfOf, lanesOf, hash, isSpecial } from './city.js';
import { rng } from './math.js';

export const INSTANCE_FLOATS = 20;
const ASPHALT = { c: [0.035, 0.037, 0.045], r: 0.7, k: K.ASPHALT };
const PAVE = { c: [0.07, 0.072, 0.085], r: 0.85, k: K.PAVEMENT };
const WHITE = { c: [0.55, 0.57, 0.6], r: 0.5 }, AMBER = { c: [0.65, 0.4, 0.03], r: 0.5 };
const CONCRETE = { c: [0.11, 0.115, 0.13], r: 0.8 };
const CYAN = [0.05, 0.85, 1], PINK = [1, 0.08, 0.55], VIOLET = [0.55, 0.15, 1], ORANGE = [1, 0.45, 0.05], LIME = [0.4, 1, 0.25], RED = [1, 0.04, 0.08];
const NEON = [CYAN, PINK, VIOLET, ORANGE, LIME];
const PALETTE = {
  downtown: [[0.035, 0.05, 0.085], [0.06, 0.045, 0.09], [0.03, 0.07, 0.09], [0.09, 0.09, 0.11]],
  commercial: [[0.09, 0.05, 0.08], [0.05, 0.07, 0.11], [0.12, 0.1, 0.1]],
  residential: [[0.13, 0.085, 0.065], [0.1, 0.1, 0.11], [0.07, 0.09, 0.08]],
  industrial: [[0.09, 0.075, 0.06], [0.07, 0.07, 0.075], [0.11, 0.06, 0.035]],
};

export function buildChunk(city, ci, cj) {
  const r = rng((city.S ^ Math.imul(ci, 73856093) ^ Math.imul(cj, 19349663)) >>> 0);
  const origin = city.warp(ci * B, cj * B);
  const road = new Mesh();
  const lists = { major: [], minor: [], poles: [], signs: [], holo: [] };
  const P = (u, v, y) => { const w = city.warp(u, v); return [w[0] - origin[0], y, w[1] - origin[1]]; };

  /** Instance of a unit box (x,z in ±.5, y 0..1) or quad, bent to follow the streets. */
  function put(list, u, v, y, sx, sy, sz, color, kind = K.PLAIN, glow = color, yaw = 0, seed = r()) {
    const j = city.jacobian(u, v), c = Math.cos(yaw), s = Math.sin(yaw), p = P(u, v, y);
    const dir = (du, dv, len) => [(du + j.xv * dv) * len, 0, -(dv + j.vu * du) * len];
    list.push(...dir(c, s, sx), 0, sy, 0, ...dir(s, -c, sz), ...p, ...color, ...glow, kind, seed);
  }
  const major = (...a) => put(lists.major, ...a), minor = (...a) => put(lists.minor, ...a);
  const pick = (a) => a[Math.floor(r() * a.length)];

  /** Flat strip along a road. Stores (along, edge distance) for lamp pools and wet patches. */
  function strip(axis, line, p0, p1, q0, q1, lift, mat) {
    const c = line * B, n = Math.max(1, Math.ceil((p1 - p0) / 8)), w = halfOf(line);
    for (let s = 0; s < n; s++) {
      const a = p0 + ((p1 - p0) * s) / n, b = p0 + ((p1 - p0) * (s + 1)) / n;
      const V = (p, q) => {
        const y = city.height(axis, line, p) + lift;
        return axis === 'u' ? P(p, c + q, y) : P(c + q, p, y);
      };
      const info = (p, q) => (mat.k === K.ASPHALT ? [p % 3200, 1, Math.max(0, w - Math.abs(q))] : [0, 1, 0]);
      for (const [p, q] of [[a, q0], [a, q1], [b, q1], [a, q0], [b, q1], [b, q0]]) road.vertex(V(p, q), info(p, q), mat);
    }
  }

  function segment(axis, line, k) {
    if (!city.hasEdge(axis, line, k)) return;
    const nodeAt = (n) => (axis === 'u' ? city.node(n, line) : city.node(line, n));
    const a = nodeAt(k), b = nodeAt(k + 1), w = halfOf(line), lanes = lanesOf(line);
    const start = k * B + (a.junction ? halfOf(k) : 0), end = (k + 1) * B - (b.junction ? halfOf(k + 1) : 0);
    strip(axis, line, start, end, -w, w, 0.02, ASPHALT);
    const m0 = start + (a.junction ? 5 : 0), m1 = end - (b.junction ? 5 : 0);
    for (const d of [-0.18, 0.18]) strip(axis, line, m0, m1, d - 0.07, d + 0.07, 0.035, AMBER);
    for (const side of [-1, 1]) {
      strip(axis, line, m0, m1, side * (w - 0.5) - 0.07, side * (w - 0.5) + 0.07, 0.035, WHITE);
      for (let l = 1; l < lanes; l++) for (let p = Math.ceil(m0 / 10) * 10; p + 4 < m1; p += 10) strip(axis, line, p, p + 4, side * l * LANE - 0.06, side * l * LANE + 0.06, 0.035, WHITE);
      for (const [n, at, dir] of [[a, start, 1], [b, end, -1]]) {
        if (!n.junction) continue;
        for (let q = -w + 0.9; q < w - 0.8; q += 1.3) strip(axis, line, at + (dir > 0 ? 0.6 : -3.2), at + (dir > 0 ? 3.2 : -0.6), q, q + 0.6, 0.035, WHITE); // zebra
        const stopSide = axis === 'u' ? dir : -dir; // the approach lanes keep to the right
        strip(axis, line, at + (dir > 0 ? 3.9 : -4.3), at + (dir > 0 ? 4.3 : -3.9), Math.min(0, stopSide * (w - 0.5)), Math.max(0, stopSide * (w - 0.5)), 0.035, WHITE);
      }
    }
    // Lamps, barriers, supports and tunnel shell every 16 m.
    const c = line * B, yaw = axis === 'u' ? 0 : Math.PI / 2;
    const pos = (p, q) => (axis === 'u' ? [p, c + q] : [c + q, p]);
    const lampColor = lanes === 3 ? CYAN : lanes === 2 ? PINK : ORANGE;
    for (let p = start + 8, n = 0; p < end - 2; p += 16, n++) {
      const h = city.height(axis, line, p);
      for (const side of [-1, 1]) {
        if (h > -0.3 && n % 2 === 0) { // street lamp
          const [u, v] = pos(p, side * (w + 0.9)), [au, av] = pos(p, side * (w - 0.3));
          put(lists.poles, u, v, h, 0.22, 7.5, 0.22, [0.08, 0.09, 0.11]);
          minor(au, av, h + 7.4, 1.4, 0.18, 0.5, lampColor, K.NEON, lampColor, yaw + Math.PI / 2);
        }
      }
      if (isSpecial(line) && Math.abs(h) > 0.15) {
        const prev = city.height(axis, line, p - 8), next = city.height(axis, line, p + 8), mid = (prev + next) / 2;
        for (const side of [-1, 1]) {
          const [u, v] = pos(p, side * (w + 0.35));
          if (h > 0) { // deck: barrier with a light strip
            major(u, v, mid - 1.1, 16.4, 2.1, 0.6, [0.1, 0.11, 0.14], K.PLAIN, [0, 0, 0], yaw);
            minor(u, v, mid + 1.02, 16.4, 0.12, 0.7, CYAN, K.NEON, CYAN, yaw);
          } else { // trench or tunnel wall
            major(u, v, h - 0.2, 16.4, -h + 0.9, 0.6, [0.07, 0.075, 0.09], K.PLAIN, [0, 0, 0], yaw);
            const [iu, iv] = pos(p, side * (w + 0.02));
            minor(iu, iv, h + 2.2, 15, 0.18, 0.08, side > 0 ? PINK : CYAN, K.NEON, side > 0 ? PINK : CYAN, yaw);
          }
        }
        if (h > 0.15) {
          const [u, v] = pos(p, 0);
          major(u, v, mid - 1.1, 16.4, 1, 2 * w, [0.09, 0.095, 0.11], K.PLAIN, [0, 0, 0], yaw);
          if (h > 3 && n % 2 === 0) for (const side of [-1, 1]) { const [su, sv] = pos(p, side * (w - 1)); if (Math.abs(p - Math.round(p / B) * B) > 16) major(su, sv, 0, 1.3, h - 1, 1.3, [0.1, 0.1, 0.12], K.PLAIN, [0, 0, 0], yaw); }
        } else if (h < -5.8) { // covered: ceiling lights and a lid at street level
          const [u, v] = pos(p, 0);
          major(u, v, -0.7, 16.4, 0.65, 2 * w + 1.4, [0.05, 0.055, 0.07], K.PLAIN, [0, 0, 0], yaw);
          minor(u, v, -0.8, 5, 0.1, 0.7, n % 2 ? CYAN : VIOLET, K.NEON, n % 2 ? CYAN : VIOLET, yaw);
        }
      }
    }
    // Ground under a flyover.
    if (isSpecial(line) && city.height(axis, line, (start + end) / 2) > 1) {
      const rect = (p, q) => { const [u, v] = pos(p, q); return P(u, v, -0.03); };
      for (let p = k * B; p < (k + 1) * B - 1; p += 16) road.quad(rect(p, -w), rect(p, w), rect(p + 16, w), rect(p + 16, -w), PAVE);
    }
  }

  /** Overhead structures that make a district recognisable from the driver's seat. */
  function streetFeatures(axis, line, k) {
    if (!city.hasEdge(axis, line, k) || isSpecial(line)) return;
    const district = city.district(ci, cj), w = halfOf(line), c = line * B, yaw = axis === 'u' ? Math.PI / 2 : 0;
    const across = yaw + Math.PI / 2; // long side spanning the street
    const pos = (p, q) => (axis === 'u' ? [p, c + q] : [c + q, p]);
    const post = (p, q, h, color) => { const [u, v] = pos(p, q); put(lists.poles, u, v, 0, 0.5, h, 0.5, color); };
    const span = (p, y, sy, sz, color, kind, glow) => { const [u, v] = pos(p, 0); minor(u, v, y, 2 * w + 2.4, sy, sz, color, kind, glow, across); };
    const roll = r();
    if (district === 'industrial' && roll < 0.8) { // pipe gantry
      for (const p of [k * B + 55, k * B + 105]) {
        for (const side of [-1, 1]) post(p, side * (w + 1), 9.2, [0.3, 0.13, 0.03]);
        [[7.2, [0.32, 0.12, 0.02]], [8.2, [0.08, 0.16, 0.17]]].forEach(([y, color], n) => span(p + n * 0.6, y, 0.8, 0.8, color, K.PLAIN, color));
        span(p, 9.1, 0.18, 0.3, ORANGE, K.NEON, ORANGE);
      }
    } else if ((district === 'commercial' && roll < 0.75) || (district === 'downtown' && roll < 0.45)) { // screen gantry
      const p = k * B + 80, neon = pick(NEON);
      for (const side of [-1, 1]) post(p, side * (w + 1), 11.4, [0.09, 0.1, 0.13]);
      span(p, 7.3, 0.3, 0.5, neon, K.NEON, neon);
      const [u, v] = pos(p, 0), bw = Math.min(2 * w - 3, 17);
      put(lists.signs, u, v, 7.6, bw, 4.4, 1, [1, 1, 1], K.BILLBOARD, neon, yaw + Math.PI);
    } else if (district === 'residential') { // strings of lanterns
      for (const p of [k * B + 45, k * B + 80, k * B + 115]) {
        for (const side of [-1, 1]) post(p, side * (w + 1), 7.2, [0.08, 0.06, 0.05]);
        for (let q = -w + 1; q <= w - 1; q += 2.2) { const [u, v] = pos(p, q); minor(u, v, 6.4 + (q * q) / (w * w) * 0.5, 0.45, 0.6, 0.45, [1, 0.25, 0.08], K.NEON, [1, 0.25, 0.08]); }
      }
    }
  }

  // Intersection
  const n = city.node(ci, cj), wx = halfOf(ci), wz = halfOf(cj), cu = ci * B, cv = cj * B;
  if (n.junction) {
    const quad = (u0, v0, u1, v1, y, mat) => {
      const vs = [[u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]];
      for (const [u, v] of vs) road.vertex(P(u, v, y), mat.k === K.ASPHALT ? [8, 1, 3] : [0, 1, 0], mat);
    };
    quad(cu - wx, cv - wz, cu + wx, cv + wz, 0.02, ASPHALT);
    if (!n.n) quad(cu - wx, cv + wz - 0.5, cu + wx, cv + wz, 0.06, CONCRETE);
    if (!n.s) quad(cu - wx, cv - wz, cu + wx, cv - wz + 0.5, 0.06, CONCRETE);
    if (!n.e) quad(cu + wx - 0.5, cv - wz, cu + wx, cv + wz, 0.06, CONCRETE);
    if (!n.w) quad(cu - wx, cv - wz, cu - wx + 0.5, cv + wz, 0.06, CONCRETE);
    if (n.arms > 2) for (const [du, dv] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) put(lists.poles, cu + du * (wx + 1), cv + dv * (wz + 1), 0, 0.28, 5, 0.28, [0.07, 0.07, 0.08]);
  }
  segment('u', cj, ci);
  segment('v', ci, cj);
  for (const [axis, line, k] of [['u', cj, ci], ['v', ci, cj]]) streetFeatures(axis, line, k);

  // Block ground, then buildings.
  const u0 = cu + wx, u1 = cu + B - halfOf(ci + 1), v0 = cv + wz, v1 = cv + B - halfOf(cj + 1);
  const gu0 = city.hasEdge('v', ci, cj) ? u0 : cu, gu1 = city.hasEdge('v', ci + 1, cj) ? u1 : cu + B;
  const gv0 = city.hasEdge('u', cj, ci) ? v0 : cv, gv1 = city.hasEdge('u', cj + 1, ci) ? v1 : cv + B;
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
    const ua = gu0 + ((gu1 - gu0) * a) / 6, ub = gu0 + ((gu1 - gu0) * (a + 1)) / 6, va = gv0 + ((gv1 - gv0) * b) / 6, vb = gv0 + ((gv1 - gv0) * (b + 1)) / 6;
    road.quad(P(ua, va, 0), P(ub, va, 0), P(ub, vb, 0), P(ua, vb, 0), PAVE);
  }

  const district = city.district(ci, cj);
  const cells = district === 'downtown' ? 2 : district === 'commercial' ? 2 : 3;
  const su = (u1 - u0 - 8) / cells, sv = (v1 - v0 - 8) / cells;
  const towers = [];
  for (let a = 0; a < cells; a++) for (let b = 0; b < cells; b++) {
    if (cells === 3 && a === 1 && b === 1) continue;
    const u = u0 + 4 + su * (a + 0.5), v = v0 + 4 + sv * (b + 0.5);
    const color = pick(PALETTE[district]), neon = pick(NEON);
    // faces that look onto a road: [yaw, du, dv]
    const faces = [];
    if (b === 0) faces.push([0, 0, -1]);
    if (b === cells - 1) faces.push([Math.PI, 0, 1]);
    if (a === 0) faces.push([-Math.PI / 2, -1, 0]);
    if (a === cells - 1) faces.push([Math.PI / 2, 1, 0]);
    let w = su * (0.6 + r() * 0.3), d = sv * (0.6 + r() * 0.3), h;
    if (district === 'industrial') {
      h = 7 + r() * 11;
      major(u, v, 0, w, h, d, color, K.PLAIN, color);
      for (const y of [h * 0.35, h * 0.72]) minor(u, v, y, w + 0.15, 0.45, d + 0.15, ORANGE, K.NEON, r() > 0.5 ? ORANGE : [0.9, 0.7, 0.1]);
      major(u, v, h, w * 0.7, 1.6, d * 0.9, [0.06, 0.06, 0.065]);
      if (r() > 0.4) { // chimney with smoke
        const cuu = u + w * 0.25, cvv = v + d * 0.2, ch = h + 18 + r() * 24;
        put(lists.poles, cuu, cvv, 0, 3.2, ch, 3.2, [0.13, 0.1, 0.09]);
        minor(cuu, cvv, ch - 1.5, 3.6, 0.4, 3.6, RED, K.NEON, RED);
        for (let s = 0; s < 3; s++) put(lists.holo, cuu, cvv, ch + s * 3, 9 + s * 4, 9 + s * 4, 1, [0.1, 0.1, 0.12], K.SMOKE, [0.1, 0.1, 0.12]);
      }
      if (r() > 0.45) for (let s = 0; s < 3; s++) put(lists.poles, u - w * 0.3 + s * 4.5, v - d / 2 - 2.5, 0, 3.6, 6 + r() * 4, 3.6, [0.16, 0.13, 0.1]); // tanks
      for (let s = 0; s < 2; s++) major(u, v - d / 2 - 0.5, 3 + s * 1.3, w + 3, 0.7, 0.7, s ? [0.2, 0.09, 0.03] : [0.1, 0.14, 0.15]); // pipes
    } else {
      h = district === 'downtown' ? 55 + r() * r() * 170 : district === 'commercial' ? 18 + r() * 42 : 14 + r() * 26;
      if (district === 'commercial') { w = su * 0.86; d = sv * 0.86; }
      const tiers = district === 'downtown' ? 1 + Math.floor(r() * 3) : 1;
      let y = 0, tw = w, td = d;
      for (let t = 0; t < tiers; t++) {
        const th = tiers === 1 ? h : (h * [0.6, 0.27, 0.13][t]) / [0.6, 0.87, 1][tiers - 1];
        major(u, v, y, tw, th, td, color, K.FACADE, district === 'residential' ? [1, 0.65, 0.32] : neon);
        y += th; tw *= 0.74; td *= 0.74;
        minor(u, v, y - 0.2, tw / 0.74 + 0.3, 0.35, td / 0.74 + 0.3, neon, K.NEON, neon);
      }
      towers.push({ a, b, u, v, w, d, h: tiers === 1 ? h : h * 0.55 });
      // rooftop plant and antennas
      for (let s = 0; s < 3; s++) minor(u + (r() - 0.5) * tw, v + (r() - 0.5) * td, y, 2 + r() * 4, 1 + r() * 2.5, 2 + r() * 4, [0.08, 0.085, 0.1]);
      if (r() > 0.55) { put(lists.poles, u, v, y, 0.3, 8 + r() * 18, 0.3, [0.1, 0.1, 0.12]); }
      if (district === 'downtown' && r() > 0.6) { // hologram on a projector mast
        put(lists.poles, u, v, y, 0.8, 7, 0.8, [0.1, 0.1, 0.12]);
        put(lists.holo, u, v, y + 7, 20, 20, 1, neon, K.HOLO, neon, pick([0, Math.PI / 2]));
      }
      for (const [yaw, du, dv] of faces) {
        const fw = du ? d : w, out = (du ? w : d) / 2 + 0.12;
        const fu = u + du * out, fv = v + dv * out;
        if (r() > (district === 'downtown' ? 0.35 : district === 'commercial' ? 0.15 : 0.75)) {
          const bw = Math.min(fw * 0.85, district === 'commercial' ? 22 : 15), bh = district === 'commercial' ? bw * 0.62 : bw * 0.55;
          if (h > bh + 8) put(lists.signs, fu, fv, 6 + r() * Math.min(h - bh - 7, 24), bw, bh, 1, [1, 1, 1], K.BILLBOARD, neon, yaw);
        }
        if (h > 16 && r() > 0.35) { // vertical ad blade sticking out over the pavement, readable from the road
          const t = (r() - 0.5) * fw * 0.8, y = 6 + r() * 6, bw = 3.2 + r() * 1.6, bh = bw * 1.5, glow = pick(NEON);
          const bu = fu + (dv ? t : du * (bw / 2 + 0.2)), bv = fv + (du ? t : dv * (bw / 2 + 0.2));
          put(lists.signs, bu, bv, y, bw, bh, 1, [1, 1, 1], K.BILLBOARD, glow, yaw + Math.PI / 2);
          minor(bu, bv, y - 0.2, bw + 0.3, 0.2, 0.3, glow, K.NEON, glow, yaw + Math.PI / 2);
        }
        if (r() > 0.3) minor(fu, fv, 0.3, fw * 0.9, 3.4, 0.15, pick(NEON), K.SHOP, pick(NEON), yaw); // storefront
        if (r() > 0.55) { const t = (r() - 0.5) * fw * 0.8; minor(fu + (dv ? t : 0), fv + (du ? t : 0), 5, 0.35, Math.max(4, h * 0.5), 0.25, neon, K.NEON, neon, yaw); }
        if (district === 'residential') for (let y2 = 7; y2 < h - 3; y2 += 6) minor(fu + du * 0.5, fv + dv * 0.5, y2, fw * 0.8, 0.25, 1.1, [0.09, 0.08, 0.08], K.PLAIN, [0, 0, 0], yaw);
      }
    }
  }
  // Skybridges between neighbouring towers, seated in both walls.
  for (const t of towers) for (const o of towers) {
    if (o.b !== t.b || o.a !== t.a + 1 || r() > 0.5) continue;
    const top = Math.min(t.h, o.h) - 6;
    if (top < 16) continue;
    const y = 14 + r() * (top - 14), from = t.u + t.w * 0.3, to = o.u - o.w * 0.3;
    major((from + to) / 2, (t.v + o.v) / 2, y, to - from, 3.2, 4, [0.05, 0.09, 0.13], K.FACADE, CYAN);
    minor((from + to) / 2, (t.v + o.v) / 2, y - 0.25, to - from, 0.25, 4.3, PINK, K.NEON, PINK);
  }
  // Street furniture on the pavement.
  for (let s = 0; s < 10; s++) {
    const along = r(), face = Math.floor(r() * 2), u = face ? u0 + 1.8 : u0 + along * (u1 - u0), v = face ? v0 + along * (v1 - v0) : v0 + 1.8;
    const type = r();
    if (type < 0.35) { minor(u, v, 0, 1.1, 2.2, 0.7, [0.1, 0.11, 0.13]); minor(u, v, 0.8, 1.14, 1.1, 0.74, CYAN, K.NEON, pick(NEON)); } // vending machine
    else if (type < 0.6) minor(u, v, 0, 2.4, 0.5, 0.7, [0.09, 0.06, 0.05]); // bench
    else if (type < 0.8) { put(lists.poles, u, v, 0, 0.5, 1.1, 0.5, [0.14, 0.14, 0.16]); minor(u, v, 1.1, 0.6, 0.12, 0.6, ORANGE, K.NEON, ORANGE); } // bollard
    else put(lists.holo, u, v, 0.6, 2.4, 3.6, 1, pick(NEON), K.HOLO, pick(NEON), face ? -Math.PI / 2 : 0); // ad totem
  }

  const out = { origin, road, district, key: `${ci},${cj}` };
  for (const name of Object.keys(lists)) out[name] = new Float32Array(lists[name]);
  return out;
}

/** Unit geometry shared by every instance. */
export function unitMeshes() {
  const m = { c: [1, 1, 1], r: 0.6 };
  const box = new Mesh(); box.box(0, 0.5, 0, 1, 1, 1, m);
  const pole = new Mesh(); pole.cone(0, 0, 0, 0.5, 0.5, 1, 10, m); pole.blob(0, 1, 0, 0.5, 0.02, 8, m);
  const quad = new Mesh(); quad.quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0], m);
  return { box, pole, quad };
}
export { hash };
