// One-way traffic on the straight street: car following (IDM) and lane changes.
import { LANE, LANES, laneCenter } from './city.js';
import { clamp, rng } from './math.js';

const KINDS = [['sports', 4.5, 0.14], ['sedan', 4.9, 0.2], ['suv', 4.8, 0.16], ['coupe', 4.4, 0.13], ['ev', 4.6, 0.14], ['city', 3.6, 0.09], ['wagon', 4.8, 0.09], ['truck', 7.8, 0.03], ['bus', 10.4, 0.02]];
const COLORS = [[0.6, 0.02, 0.02], [0.02, 0.08, 0.32], [0.65, 0.66, 0.68], [0.02, 0.02, 0.025], [0.8, 0.8, 0.78], [0.02, 0.2, 0.12], [0.75, 0.4, 0.02], [0.3, 0.02, 0.35], [0.0, 0.3, 0.35]];
export const PLAYER_LENGTH = 4.6;
export function createTraffic(city, count = 30, seed = 1, player = { u: 1.75, v: 0 }) {
  const t = { city, count, rand: rng(seed), cars: [], time: 0 };
  for (let i = 0; i < count * 8 && t.cars.length < count; i++) spawn(t, player, -100, 380);
  return t;
}

export const SPACING = { sameLane: 70, window: 35, playerAhead: 180, playerBehind: 120 };
const abreast = (cars, p, range, self) => cars.filter((c) => c !== self && Math.abs(c.p - p) < range).length;

function spawn(t, player, min, max) {
  const r = t.rand, lane = Math.floor(r() * LANES), p = player.v + min + r() * (max - min), u = laneCenter(lane);
  // never close to the player, never bumper to bumper, never more than two side by side
  if (p - player.v < (min > 0 ? SPACING.playerAhead : 45) && player.v - p < SPACING.playerBehind) return;
  if (t.cars.some((c) => c.lane === lane && Math.abs(c.p - p) < SPACING.sameLane) || abreast(t.cars, p, SPACING.window) > 1) return;
  let pick = r(), kind = KINDS[0];
  for (const k of KINDS) { pick -= k[2]; if (pick <= 0) { kind = k; break; } }
  const v0 = (kind[1] > 6 ? 45 + r() * 20 : 50 + r() * 65) / 3.6;
  t.cars.push({ kind: kind[0], length: kind[1], color: COLORS[Math.floor(r() * COLORS.length)], lane, p, u, v: p, y: 0, du: 0, dv: 1,
    v0, speed: v0 * 0.9, a: 0, cooldown: 2 + r() * 5, braking: false, wheelAngle: 0 });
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

export function stepTraffic(t, player, dt) {
  t.time += dt;
  const me = { u: player.u, p: player.v, speed: player.speed ?? 0, length: PLAYER_LENGTH };
  const objects = [...t.cars, me];
  const lead = (c, u) => {
    let gap = Infinity, speed = 0;
    for (const o of objects) {
      const g = o.p - c.p - (c.length + o.length) / 2;
      if (o !== c && o.p > c.p && Math.abs(o.u - u) < 2.1 && g < gap) { gap = g; speed = o.speed; }
    }
    return { gap, speed };
  };
  for (const c of t.cars) {
    const ahead = lead(c, c.u);
    c.a = idm(c.speed, c.v0, ahead.gap, ahead.speed);
    // a third car drawing level would form a wall: the one behind eases off
    const beside = t.cars.filter((o) => o !== c && o.p >= c.p && o.p - c.p < 30);
    if (beside.length > 1 && c.p > player.v - 20) c.a = Math.min(c.a, c.speed > 8 ? -1.5 : 0);
    c.braking = c.a < -1.2;
    c.cooldown -= dt;
    if (c.a < -0.3 && c.cooldown <= 0) {
      const lane = [c.lane - 1, c.lane + 1].find((l) => l >= 0 && l < LANES && !(Math.abs(laneCenter(l) - me.u) < 2.4 && c.p > me.p - 25 && c.p - me.p < 60 + Math.max(0, me.speed - c.speed) * 4) && // never cut in front of the player
        !objects.some((o) => o !== c && Math.abs(o.u - laneCenter(l)) < 2.4 && o.p - c.p < 25 && c.p - o.p < 18 + Math.max(0, o.speed - c.speed) * 2.5));
      if (lane !== undefined) c.lane = lane;
      c.cooldown = 3;
    }
  }
  for (const c of t.cars) {
    c.speed = Math.max(0, c.speed + c.a * dt);
    const ahead = lead(c, c.u), move = Math.min(c.speed * dt, Math.max(0, ahead.gap - 0.4));
    if (move < c.speed * dt) c.speed = Math.min(c.speed, ahead.speed);
    // courtesy: move over inside the lane while the player is coming past alongside
    const gap = c.u - me.u, behind = c.p - me.p;
    const passing = behind > -6 && behind < 40 && me.speed > c.speed + 1 && Math.abs(gap) > 1 && Math.abs(gap) < 4.5;
    const goal = clamp(laneCenter(c.lane) + (passing ? Math.sign(gap) * 0.7 : 0), laneCenter(0) - 0.4, laneCenter(LANES - 1) + 0.4);
    const rate = Math.min(1.6 * dt, move * 0.2), side = clamp(goal - c.u, -rate, rate);
    c.u += side; c.p += move; c.v = c.p;
    const l = Math.hypot(side, move) || 1;
    c.du = move ? side / l : 0; c.dv = move ? move / l : 1;
    c.wheelAngle = (c.wheelAngle + move / 0.34) % (Math.PI * 2);
  }
  t.cars = t.cars.filter((c) => c.p > player.v - 130 && c.p < player.v + 450);
  if (t.cars.length < t.count) me.speed > 15 ? spawn(t, player, 180, 440) : spawn(t, player, -129, 440);
}

/** Real body widths in metres. */
export const WIDTHS = { sports: 2, sedan: 1.92, suv: 2.04, coupe: 1.9, ev: 1.94, city: 1.76, wagon: 1.9, truck: 2.5, bus: 2.55 };
export const PLAYER_WIDTH = 2.1;

/**
 * Box contact between the player and traffic. `me` = {u, v, y}. Pushes out along the
 * shallower axis only, so a brush along the side never throws the car forward or back.
 */
export function resolveContact(t, me) {
  let hit = null;
  for (const c of t.cars) {
    const du = me.u - c.u, dv = me.v - c.v;
    const x = (PLAYER_WIDTH + (WIDTHS[c.kind] ?? 2)) / 2 - Math.abs(du), z = (PLAYER_LENGTH + c.length) / 2 - Math.abs(dv);
    if (Math.abs(c.y - me.y) > 3 || x <= 0 || z <= 0) continue;
    const side = x < z;
    if (side) me.u += Math.sign(du || 1) * (x + 0.02);
    else { me.v += Math.sign(dv || 1) * (z + 0.02); c.speed *= 0.6; }
    c.p = c.v;
    hit = { car: c, side };
  }
  return hit;
}
