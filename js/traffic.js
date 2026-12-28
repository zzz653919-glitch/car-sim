// Traffic AI in road coordinates: s = metres along the road, d = lateral offset.
// Car following uses the Intelligent Driver Model; lane changes check both gaps.
import { ROAD } from './config.js';
import { clamp, rng } from './math.js';

const KINDS = [['hatch', 4.0, 0.34], ['sport', 4.7, 0.24], ['suv', 4.7, 0.24], ['truck', 7.8, 0.11], ['bus', 10.4, 0.07]];
const COLORS = [[0.6, 0.02, 0.02], [0.02, 0.08, 0.32], [0.65, 0.66, 0.68], [0.02, 0.02, 0.025], [0.8, 0.8, 0.78], [0.02, 0.2, 0.12], [0.75, 0.4, 0.02], [0.18, 0.2, 0.23]];
const PLAYER_LENGTH = 4.7;

export function createTraffic(count = 18, seed = 7) {
  const t = { cars: [], rand: rng(seed), count };
  const player = { s: 0, d: 0, v: 0 };
  for (let i = 0; i < count; i++) spawn(t, player, -90, 480);
  return t;
}

function pickKind(r) {
  let u = r();
  for (const k of KINDS) { u -= k[2]; if (u <= 0) return k; }
  return KINDS[0];
}

function spawn(t, player, from, to) {
  const r = t.rand;
  for (let attempt = 0; attempt < 30; attempt++) {
    const [kind, length] = pickKind(r), lane = Math.floor(r() * 3), s = player.s + from + r() * (to - from);
    const heavy = length > 6, desired = (heavy ? 68 + r() * 15 : 75 + r() * 45) / 3.6;
    const clear = t.cars.every((c) => c.lane !== lane || Math.abs(c.s - s) > (c.length + length) / 2 + 35)
      && (Math.abs(s - player.s) > 40 || (lane !== 1 && Math.abs(s - player.s) > 12));
    if (!clear) continue;
    t.cars.push({ kind, length, lane, s, d: ROAD.lanes[lane], v: desired, desired, color: COLORS[Math.floor(r() * COLORS.length)], cooldown: 2 + r() * 4, wheelAngle: 0, braking: false });
    return true;
  }
  return false;
}

const inLane = (o, lane) => Math.abs(o.d - ROAD.lanes[lane]) < 2.4 || o.lane === lane;

/** Nearest vehicle ahead and behind a position in a lane, with bumper gaps. */
function neighbours(all, self, lane) {
  let ahead = null, behind = null, gapA = Infinity, gapB = Infinity;
  for (const o of all) {
    if (o === self || !inLane(o, lane)) continue;
    const half = (o.length + self.length) / 2, ds = o.s - self.s;
    if (ds >= 0) { if (ds - half < gapA) { gapA = ds - half; ahead = o; } }
    else if (-ds - half < gapB) { gapB = -ds - half; behind = o; }
  }
  return { ahead, behind, gapA, gapB };
}

export function idm(v, desired, gap, leadV) {
  const free = 1 - Math.pow(v / desired, 4);
  if (gap === Infinity) return 1.8 * free;
  const want = 4 + Math.max(0, v * 1.4 + (v * (v - leadV)) / (2 * Math.sqrt(1.8 * 2.5)));
  return clamp(1.8 * (free - Math.pow(want / Math.max(gap, 0.5), 2)), -9, 1.8);
}

export function stepTraffic(t, player, dt) {
  const me = { s: player.s, d: player.d, v: player.v, length: PLAYER_LENGTH, lane: -1 };
  const all = [...t.cars, me];
  for (const c of t.cars) {
    const n = neighbours(all, c, c.lane);
    let a = idm(c.v, c.desired, n.gapA, n.ahead?.v ?? 0);
    c.cooldown -= dt;
    if (c.cooldown <= 0 && Math.abs(c.d - ROAD.lanes[c.lane]) < 0.1 && c.v > 5) {
      for (const lane of [c.lane - 1, c.lane + 1]) {
        if (lane < 0 || lane > 2) continue;
        const m = neighbours(all, c, lane);
        const safeAhead = m.gapA > 8 + c.v * 0.7;
        const safeBehind = m.gapB > 8 + Math.max(0, (m.behind?.v ?? 0) - c.v) * 3 + (m.behind?.v ?? 0) * 0.5;
        if (safeAhead && safeBehind && idm(c.v, c.desired, m.gapA, m.ahead?.v ?? 0) > a + 0.5) { c.lane = lane; c.cooldown = 7; break; }
      }
      if (c.cooldown <= 0) c.cooldown = 1;
    }
    c.braking = a < -1.2;
    c.a = a;
  }
  for (const c of t.cars) {
    c.v = Math.max(0, c.v + c.a * dt);
    c.s += c.v * dt;
    c.wheelAngle = (c.wheelAngle + (c.v / 0.34) * dt) % (Math.PI * 2);
    const target = ROAD.lanes[c.lane];
    const rate = Math.min(1.4, c.v * 0.12) * dt;
    c.d += clamp(target - c.d, -rate, rate);
  }
  // Last-resort separation so AI vehicles never interpenetrate.
  const sorted = [...t.cars].sort((a, b) => b.s - a.s);
  for (let i = 1; i < sorted.length; i++) {
    for (let j = 0; j < i; j++) {
      const f = sorted[j], b = sorted[i], min = (f.length + b.length) / 2 + 0.6;
      if (Math.abs(f.d - b.d) < 2.2 && f.s - b.s < min) { b.s = f.s - min; b.v = Math.min(b.v, f.v); }
    }
  }
  for (let i = t.cars.length - 1; i >= 0; i--) {
    const rel = t.cars[i].s - player.s;
    if (rel < -160 || rel > 650) t.cars.splice(i, 1);
  }
  if (t.cars.length < t.count) {
    // Refill out of sight: ahead in the haze, or behind if the player is slow.
    if (player.v < 17 && t.rand() < 0.5) spawn(t, player, -150, -100);
    else spawn(t, player, 380, 620);
  }
}

/** Returns the vehicle the player overlaps, if any. */
export function playerHit(t, player) {
  return t.cars.find((c) => Math.abs(c.s - player.s) < (c.length + PLAYER_LENGTH) / 2 && Math.abs(c.d - player.d) < (c.length > 6 ? 2.2 : 1.88)) || null;
}

/** Separate the player from any vehicle it touches. Mutates the car (world x/z) or the AI car. */
export function resolveContact(t, player, car) {
  const c = playerHit(t, player);
  if (!c) return false;
  const along = c.s - player.s, side = player.d - c.d;
  const overlapS = (c.length + PLAYER_LENGTH) / 2 - Math.abs(along);
  const overlapD = (c.length > 6 ? 2.2 : 1.88) - Math.abs(side);
  if (overlapD < overlapS && overlapD < 0.8) { // side swipe
    car.x += (Math.sign(side) || 1) * (overlapD + 0.02);
    car.v *= 0.985;
  } else if (along > 0) { // player ran into the car ahead
    car.z += overlapS + 0.05;
    car.v = Math.min(car.v, c.v * 0.85);
    car.maxSpeed = Math.max(car.maxSpeed, car.v);
  } else { // AI car behind
    c.s -= overlapS + 0.05;
    c.v = Math.min(c.v, car.v);
  }
  return true;
}
