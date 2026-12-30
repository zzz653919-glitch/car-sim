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

// wheelbase m, wheel radius m, steering rate rad/s, anticipation s, lateral limit m/s², roll rad per m/s², spring, damper
export const HANDLING = {
  sports: [2.7, 0.35, 0.35, 1.3, 2.4, 0.0035, 110, 15], coupe: [2.65, 0.34, 0.32, 1.35, 2.3, 0.004, 100, 14],
  sedan: [2.98, 0.34, 0.25, 1.6, 1.9, 0.0055, 80, 13], wagon: [2.94, 0.35, 0.23, 1.65, 1.8, 0.0058, 75, 12],
  ev: [3.07, 0.36, 0.28, 1.5, 2, 0.004, 95, 14], city: [2.3, 0.31, 0.3, 1.45, 1.9, 0.0065, 70, 11],
  suv: [2.93, 0.41, 0.2, 1.8, 1.6, 0.0085, 55, 10], truck: [5, 0.5, 0.12, 2.4, 1, 0.009, 40, 10], bus: [6.2, 0.5, 0.1, 2.6, 0.9, 0.008, 35, 9],
};

/**
 * Bicycle-model steering: the driver aims at a point ahead, the front wheels turn at a limited
 * rate, and the body moves only where the wheels take it. `move` is the distance rolled this step.
 */
export function drive(c, goal, move, dt) {
  const [base, radius, rate, look, latMax, rollGain, stiff, damper] = HANDLING[c.kind] ?? HANDLING.sedan;
  const style = c.style ?? 1, v = move / dt;
  c.heading ??= 0; c.steer ??= 0; c.goal ??= c.u;
  c.goal += (goal - c.goal) * (1 - Math.exp(-dt * 2 / (look * style))); // the intention eases in
  const aim = clamp(Math.atan((c.goal - c.u) / Math.max(8, v * look * style * 0.8)), -0.18, 0.18);
  const limit = latMax / Math.max(v, 1), yawWanted = clamp((aim - c.heading) / (look * style * 0.3), -limit, limit);
  const wanted = clamp(Math.atan((base * yawWanted) / Math.max(v, 2)), -0.4, 0.4);
  c.steer += clamp((wanted - c.steer) * 8, -rate / style, rate / style) * dt;
  const yaw = (v * Math.tan(c.steer)) / base;
  c.heading += yaw * dt;
  const course = c.heading + Math.atan(0.5 * Math.tan(c.steer));
  c.u += move * Math.sin(course); c.p += move * Math.cos(course); c.v = c.p;
  c.du = Math.sin(c.heading); c.dv = Math.cos(c.heading);
  c.latAccel = v * yaw;
  const spring = (key, vel, to) => { c[vel] = (c[vel] ?? 0) + ((to - (c[key] ?? 0)) * stiff - (c[vel] ?? 0) * damper) * dt; c[key] = (c[key] ?? 0) + c[vel] * dt; };
  spring('roll', 'rollV', clamp(c.latAccel * rollGain, -0.045, 0.045));
  spring('pitch', 'pitchV', clamp((c.a ?? 0) * rollGain * 0.7, -0.035, 0.022));
  spring('heave', 'heaveV', -Math.abs(c.latAccel) * rollGain * 0.5);
  c.wheelAngle = (c.wheelAngle + move / radius) % (Math.PI * 2);
}

export const SPACING = { sameLane: 70, window: 35, playerAhead: 180, playerBehind: 120 };
const abreast = (cars, p, range, self) => cars.filter((c) => c !== self && Math.abs(c.p - p) < range).length;

function spawn(t, player, min, max) {
  const r = t.rand, lane = Math.floor(r() * LANES), p = player.v + min + r() * (max - min), u = laneCenter(lane);
  // never close to the player, never bumper to bumper, never more than two side by side
  if (p - player.v < (min > 0 ? SPACING.playerAhead : 45) && player.v - p < SPACING.playerBehind) return;
  if (t.cars.some((c) => (c.lane === lane || c.next === lane || Math.abs(c.u - u) < 2.6) && Math.abs(c.p - p) < SPACING.sameLane) || abreast(t.cars, p, SPACING.window) > 1) return;
  let pick = r(), kind = KINDS[0];
  for (const k of KINDS) { pick -= k[2]; if (pick <= 0) { kind = k; break; } }
  const v0 = (kind[1] > 6 ? 45 + r() * 20 : 50 + r() * 65) / 3.6;
  t.cars.push({ kind: kind[0], length: kind[1], color: COLORS[Math.floor(r() * COLORS.length)], lane, p, u, v: p, y: 0, du: 0, dv: 1,
    v0, style: 0.85 + r() * 0.3, speed: v0 * 0.9, a: 0, cooldown: 2 + r() * 5, braking: false, wheelAngle: 0 });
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
      if (o !== c && o.p > c.p && Math.abs(o.u - u) < 2.6 && g < gap) { gap = g; speed = o.speed; }
    }
    return { gap, speed };
  };
  for (const c of t.cars) {
    let ahead = lead(c, c.u);
    const target = laneCenter(c.lane);
    if (Math.abs(target - c.u) > 0.5) { const there = lead(c, target); if (there.gap < ahead.gap) ahead = there; }
    c.a = idm(c.speed, c.v0, ahead.gap, ahead.speed);
    // a third car drawing level would form a wall: the one behind eases off
    const beside = t.cars.filter((o) => o !== c && o.p >= c.p && o.p - c.p < 36);
    if (beside.length > 1 && c.p > player.v - 20) c.a = Math.min(c.a, c.speed > 8 ? -1.5 : 0);
    c.braking = c.a < -1.2;
    c.cooldown -= dt;
    const free = (l) => !(Math.abs(laneCenter(l) - me.u) < 2.4 && c.p > me.p - 25 && c.p - me.p < 60 + Math.max(0, me.speed - c.speed) * 4) && // never cut in front of the player
      !objects.some((o) => o !== c && (Math.abs(o.u - laneCenter(l)) < 2.4 || o.lane === l || o.next === l) && o.p - c.p < 30 && c.p - o.p < 22 + Math.max(0, o.speed - c.speed) * 3);
    if (c.next !== undefined) { // blinker first, then look again and go
      c.wait -= dt;
      if (c.wait <= 0) { if (free(c.next)) c.lane = c.next; c.next = undefined; }
    } else if (c.a < -0.3 && c.cooldown <= 0) {
      const lane = [c.lane - 1, c.lane + 1].find((l) => l >= 0 && l < LANES && free(l));
      if (lane !== undefined) { c.next = lane; c.wait = 0.9 * (c.style ?? 1); }
      c.cooldown = 5;
    }
  }
  for (const c of t.cars) {
    c.speed = Math.max(0, c.speed + c.a * dt);
    const ahead = lead(c, c.u), move = Math.min(c.speed * dt, Math.max(0, ahead.gap - 0.4));
    if (move < c.speed * dt) c.speed = Math.min(c.speed, ahead.speed);
    // courtesy: move over inside the lane while the player is coming past alongside
    const gap = c.u - me.u, behind = c.p - me.p;
    const passing = behind > -6 && behind < Math.max(45, (me.speed - c.speed) * 4.5) && me.speed > c.speed + 1 && Math.abs(gap) > 1 && Math.abs(gap) < 4.5;
    drive(c, clamp(laneCenter(c.lane) + (passing ? Math.sign(gap) * 0.7 : 0), laneCenter(0) - 0.4, laneCenter(LANES - 1) + 0.4), move, dt);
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
