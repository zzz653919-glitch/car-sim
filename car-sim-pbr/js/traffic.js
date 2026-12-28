// City traffic in plan space: car following (IDM), lane changes, signals and turning.
import { B, LANE, halfOf, lanesOf, other, hash } from './city.js';
import { clamp, rng } from './math.js';

const KINDS = [['hatch', 4.0, 0.34], ['sport', 4.7, 0.24], ['suv', 4.7, 0.24], ['truck', 7.8, 0.11], ['bus', 10.4, 0.07]];
const COLORS = [[0.6, 0.02, 0.02], [0.02, 0.08, 0.32], [0.65, 0.66, 0.68], [0.02, 0.02, 0.025], [0.8, 0.8, 0.78], [0.02, 0.2, 0.12], [0.75, 0.4, 0.02], [0.3, 0.02, 0.35], [0.0, 0.3, 0.35]];
export const PLAYER_LENGTH = 4.7;
const CYCLE = 30;

/** Signal shown to traffic travelling along `axis` at node (i, j). */
export function signal(city, i, j, axis, time) {
  const t = (time + hash(city.S, 11, i, j) * CYCLE) % CYCLE, s = axis === 'u' ? t : (t + CYCLE / 2) % CYCLE;
  return s < 10 ? 'green' : s < 12.5 ? 'yellow' : 'red';
}
export const hasSignal = (node) => node.junction && node.arms > 2;

/** Lateral side: traffic keeps right. */
const sideOf = (axis, dir) => (axis === 'u' ? -dir : dir);
export const laneAcross = (line, axis, dir, lane) => line * B + sideOf(axis, dir) * LANE * (lane + 0.5);
const point = (axis, along, across) => (axis === 'u' ? [along, across] : [across, along]);
const dirVector = (axis, dir) => (axis === 'u' ? [dir, 0] : [0, dir]);

export function createTraffic(city, count = 30, seed = 1, player = { u: 60, v: -5.25, y: 0 }) {
  const t = { city, count, rand: rng(seed), cars: [], time: 0 };
  for (let i = 0; i < count * 6 && t.cars.length < count; i++) spawn(t, player, 18, 320);
  return t;
}

function spawn(t, player, min, max) {
  const { city, rand: r } = t;
  const angle = r() * Math.PI * 2, dist = min + r() * (max - min);
  const axis = r() < 0.5 ? 'u' : 'v', pu = player.u + Math.cos(angle) * dist, pv = player.v + Math.sin(angle) * dist;
  const line = Math.round((axis === 'u' ? pv : pu) / B), along = axis === 'u' ? pu : pv;
  const k = Math.floor(along / B);
  if (!city.hasEdge(axis, line, k)) return false;
  const p = clamp(along, k * B + 22, k * B + B - 22), dir = r() < 0.5 ? 1 : -1, lane = Math.floor(r() * lanesOf(line));
  const [u, v] = point(axis, p, laneAcross(line, axis, dir, lane));
  const d = Math.hypot(u - player.u, v - player.v);
  if (d < min || t.cars.some((c) => Math.hypot(c.u - u, c.v - v) < 24)) return false;
  let u0 = r(), kind = KINDS[0];
  const industrial = city.district(Math.floor(u / B), Math.floor(v / B)) === 'industrial';
  if (industrial && r() < 0.55) kind = KINDS[3];
  else for (const K of KINDS) { u0 -= K[2]; if (u0 <= 0) { kind = K; break; } }
  if (lanesOf(line) === 1 && kind[1] > 7) kind = KINDS[1];
  const desired = (kind[1] > 6 ? 32 + r() * 10 : 36 + r() * 24) / 3.6;
  t.cars.push({
    kind: kind[0], length: kind[1], color: COLORS[Math.floor(r() * COLORS.length)], axis, line, dir, lane, p,
    across: laneAcross(line, axis, dir, lane), u, v, y: city.height(axis, line, p), du: dirVector(axis, dir)[0], dv: dirVector(axis, dir)[1],
    v0: desired, speed: desired * 0.7, a: 0, next: null, plan: null, curve: null, cooldown: 2 + r() * 5, stuck: 0, braking: false, wheelAngle: 0,
  });
  return true;
}

export function idm(v, desired, gap, leadV) {
  const free = 1 - Math.pow(v / desired, 4);
  if (gap === Infinity) return 1.8 * free;
  const want = 3 + Math.max(0, v * 1.3 + (v * (v - leadV)) / (2 * Math.sqrt(1.8 * 2.5)));
  return clamp(1.8 * (free - Math.pow(want / Math.max(gap, 0.5), 2)), -9, 1.8);
}

/** Nearest thing in the path of `c` when driving `shift` metres to the right of where it is. */
function ahead(c, objects, shift = 0, range = 70) {
  let gap = Infinity, speed = 0;
  for (const o of objects) {
    if (o === c || Math.abs(o.y - c.y) > 3) continue;
    const ru = o.u - c.u, rv = o.v - c.v, along = ru * c.du + rv * c.dv, side = ru * c.dv - rv * c.du - shift;
    if (along <= 0 || along > range || Math.abs(side) > 2.1) continue;
    // Oncoming traffic in its own lane is never "in the way"; only a real overlap of paths is.
    const heading = o.du * c.du + o.dv * c.dv;
    if (heading < -0.7 && Math.abs(side) > 1.7) continue;
    const g = along - (c.length + o.length) / 2;
    if (g < gap) { gap = g; speed = Math.max(0, o.speed * heading); }
  }
  return { gap, speed };
}

function choose(t, c, k) {
  const { city } = t, i = c.axis === 'u' ? k : c.line, j = c.axis === 'u' ? c.line : k, node = city.node(i, j);
  const plan = { k, i, j, turn: 'straight', node, dir: c.dir };
  if (!node.junction) return plan;
  const cross = other(c.axis), rightDir = c.axis === 'u' ? -c.dir : c.dir;
  const exists = (dir) => city.hasEdge(cross, k, dir > 0 ? c.line : c.line - 1);
  const options = [];
  if (city.hasEdge(c.axis, c.line, c.dir > 0 ? k : k - 1)) options.push(['straight', c.dir, 0.6]);
  if (exists(rightDir)) options.push(['right', rightDir, 0.2]);
  if (exists(-rightDir)) options.push(['left', -rightDir, 0.2]);
  let u = t.rand() * options.reduce((s, o) => s + o[2], 0);
  for (const [turn, dir, w] of options) { u -= w; if (u <= 0) return { ...plan, turn, dir }; }
  return { ...plan, turn: options[0][0], dir: options[0][1] };
}

const inBox = (o, plan) => Math.abs(o.u - plan.i * B) < halfOf(plan.i) + 2 && Math.abs(o.v - plan.j * B) < halfOf(plan.j) + 2 && Math.abs(o.y) < 2;

/** May `c` enter the junction? Cross traffic must have cleared it, and left turns yield. */
function boxClear(c, plan, objects) {
  for (const o of objects) {
    if (o === c || Math.abs(o.y) > 2) continue;
    const facing = o.du * c.du + o.dv * c.dv;
    if (inBox(o, plan) && facing < 0.7 && !(facing < -0.7 && o.speed < 1)) return false;
    if (plan.turn === 'left' && facing < -0.7 && o.speed > 2 && Math.hypot(o.u - plan.i * B, o.v - plan.j * B) < 34) return false;
  }
  return true;
}

function startTurn(c, plan) {
  const axis = other(c.axis), line = plan.k, lanes = lanesOf(line), lane = plan.turn === 'right' ? lanes - 1 : 0;
  const exit = c.line * B + plan.dir * (halfOf(c.line) + 4.5), across = laneAcross(line, axis, plan.dir, lane);
  const p0 = [c.u, c.v], p2 = point(axis, exit, across);
  const p1 = c.axis === 'u' ? [across, c.v] : [c.u, across];
  const len = (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p2[0] - p0[0], p2[1] - p0[1])) / 2;
  c.curve = { p0, p1, p2, len, t: 0, to: { axis, line, dir: plan.dir, lane, p: exit, across } };
  c.plan = null;
}

export function stepTraffic(t, player, dt) {
  const { city } = t;
  t.time += dt;
  const me = { u: player.u, v: player.v, y: player.y ?? 0, du: player.du ?? 1, dv: player.dv ?? 0, speed: player.speed ?? 0, length: PLAYER_LENGTH };
  const objects = [...t.cars, me];
  for (const c of t.cars) {
    const lead = ahead(c, objects);
    let a = idm(c.speed, c.v0, lead.gap, lead.speed);
    c.cooldown -= dt;
    if (!c.curve) {
      const k = c.dir > 0 ? Math.floor(c.p / B + 1e-6) + 1 : Math.ceil(c.p / B - 1e-6) - 1;
      if (!c.plan || c.plan.k !== k) c.plan = choose(t, c, k);
      const plan = c.plan;
      // Distance from the front bumper to the stop line.
      const stop = (k * B - c.p) * c.dir - (plan.node.junction ? halfOf(k) + 4.5 : 0) - c.length / 2;
      if (plan.node.junction) {
        if (stop < 45 && plan.turn !== 'straight') a = Math.min(a, idm(c.speed, 7, Infinity, 0));
        if (stop > -0.6 && !plan.committed) {
          const light = hasSignal(plan.node) ? signal(city, plan.i, plan.j, c.axis, t.time) : 'green';
          const canStop = stop > (c.speed * c.speed) / 7;
          const halt = light === 'red' || (light === 'yellow' && canStop) || (stop < 8 && !boxClear(c, plan, objects));
          if (halt) a = Math.min(a, idm(c.speed, c.v0, stop + 2.5, 0));
          else if (stop < 1.5) plan.committed = true;
        }
        if (plan.committed && plan.turn !== 'straight' && stop <= 1.5) startTurn(c, plan);
      }
      // Lane changes: get into the turning lane, or pass a slower vehicle.
      const lanes = lanesOf(c.line);
      if (!c.curve && lanes > 1 && c.cooldown <= 0 && c.speed > 3 && stop > 25) {
        const want = plan.turn === 'left' ? [0] : plan.turn === 'right' ? [lanes - 1] : a < 0 ? [c.lane - 1, c.lane + 1] : [];
        for (const goal of want) {
          if (goal === c.lane || goal < 0 || goal >= lanes) continue;
          const lane = c.lane + Math.sign(goal - c.lane), shift = (lane - c.lane) * LANE;
          const busy = objects.some((o) => {
            if (o === c || Math.abs(o.y - c.y) > 3) return false;
            const ru = o.u - c.u, rv = o.v - c.v, along = ru * c.du + rv * c.dv, side = ru * c.dv - rv * c.du - shift;
            return Math.abs(side) < 2.4 && along < 14 + c.speed * 0.6 && along > -(12 + Math.max(0, o.speed - c.speed) * 2.5);
          });
          if (!busy) { c.lane = lane; c.cooldown = 4; break; }
        }
        if (c.cooldown <= 0) c.cooldown = 1;
      }
    }
    c.a = a;
    c.braking = a < -1.2;
  }
  for (const c of t.cars) {
    c.speed = Math.max(0, c.speed + c.a * dt);
    let move = c.speed * dt;
    const lead = ahead(c, objects, 0, 30);
    if (move > Math.max(0, lead.gap - 0.4)) { move = Math.max(0, lead.gap - 0.4); c.speed = Math.min(c.speed, lead.speed); }
    c.wheelAngle = (c.wheelAngle + move / 0.34) % (Math.PI * 2);
    c.stuck = c.speed < 0.3 ? c.stuck + dt : 0;
    if (c.curve) {
      const q = c.curve;
      q.t = Math.min(1, q.t + move / q.len);
      const s = q.t, m = 1 - s;
      c.u = m * m * q.p0[0] + 2 * m * s * q.p1[0] + s * s * q.p2[0];
      c.v = m * m * q.p0[1] + 2 * m * s * q.p1[1] + s * s * q.p2[1];
      const du = m * (q.p1[0] - q.p0[0]) + s * (q.p2[0] - q.p1[0]), dv = m * (q.p1[1] - q.p0[1]) + s * (q.p2[1] - q.p1[1]), l = Math.hypot(du, dv) || 1;
      c.du = du / l; c.dv = dv / l;
      if (q.t >= 1) { Object.assign(c, q.to); c.curve = null; c.cooldown = 2; [c.du, c.dv] = dirVector(c.axis, c.dir); }
    } else {
      c.p += c.dir * move;
      const target = laneAcross(c.line, c.axis, c.dir, c.lane), rate = Math.min(1.6, c.speed * 0.2) * dt;
      c.across += clamp(target - c.across, -rate, rate);
      [c.u, c.v] = point(c.axis, c.p, c.across);
      [c.du, c.dv] = dirVector(c.axis, c.dir);
      c.y = city.height(c.axis, c.line, c.p);
    }
  }
  t.cars = t.cars.filter((c) => {
    const d = Math.hypot(c.u - player.u, c.v - player.v);
    return d < 420 && !(c.stuck > 35 && d > 70); // clear rare gridlock out of the player's sight
  });
  if (t.cars.length < t.count) spawn(t, player, 150, 360);
}

/**
 * Separate the player from any vehicle it touches, using circles along each body.
 * `me` = {u, v, y, du, dv}. Mutates me.u / me.v and returns the vehicle hit.
 */
export function resolveContact(t, me) {
  let hit = null;
  const circles = (o, len) => { const n = Math.ceil(len / 2), out = []; for (let i = 0; i < n; i++) { const s = -len / 2 + 1 + (i * (len - 2)) / (n - 1); out.push([o.u + o.du * s, o.v + o.dv * s]); } return out; };
  for (const c of t.cars) {
    if (Math.abs(c.y - me.y) > 3 || Math.hypot(c.u - me.u, c.v - me.v) > 9) continue;
    let best = 0, nu = 0, nv = 0;
    for (const a of circles(me, PLAYER_LENGTH)) for (const b of circles(c, c.length)) {
      const du = a[0] - b[0], dv = a[1] - b[1], d = Math.hypot(du, dv), overlap = 1.86 - d;
      if (overlap > best) { best = overlap; nu = du / (d || 1); nv = dv / (d || 1); }
    }
    if (best > 0) { me.u += nu * (best + 0.02); me.v += nv * (best + 0.02); c.speed *= 0.6; hit = c; }
  }
  return hit;
}
