// Player vehicle: four independent wheels on a sprung body. Fixed sub-steps, semi-implicit integration.
import { clamp, damp } from './math.js';
import { HALF } from './city.js';
import { SPEC, G } from './vehicle/params.js';
import { TYRE, tyreForce, tempGrip, wearGrip, loadMu, anglePeak, heatTyre } from './vehicle/tire.js';
import { puddleAt, surfaceGrip } from './vehicle/surface.js';
import { setup } from './vehicle/modes.js';
import { aeroForces } from './vehicle/aero.js';
import { createBody, stepSuspension, STATIC_SPRING, WHEEL_X, WHEEL_Y } from './vehicle/suspension.js';
import { autoShift, stepTurbo, driveTorques, stepEngineTemp, BOOST_BAR } from './vehicle/drivetrain.js';
import { stepPressure, brakeTorque, heatBrake } from './vehicle/brakes.js';

export { SPEC };
export { shiftGear } from './vehicle/drivetrain.js';

export const SUBSTEP = 1 / 480;
const L = SPEC.wheelbase, R = SPEC.wheelR;

const createWheel = (i) => ({
  omega: 0, angle: 0, load: STATIC_SPRING[i] + SPEC.unsprung * G, compression: 0, slipRatio: 0, slipAngle: 0, temp: 65, wear: 0,
  brakeTemp: 90, abs: 1, mu: TYRE.mu, usage: 0, puddle: 0, locked: false, spinning: false, fx: 0, fy: 0,
});
const createSim = () => ({ vx: 0, vy: 0, yaw: 0, ax: 0, ay: 0, seenV: 0, body: createBody(), wheelV: 0, pedal: 0, tcCut: 1 });

export function createCar() {
  return {
    x: 0, z: 0, y: 0, slope: 0, heading: 0, reverse: false, v: 0, accel: 0, latAccel: 0, yaw: 0, steer: 0, wheel: 0, gear: 1, rpm: SPEC.idle,
    shift: 0, distance: 0, time: 0, maxSpeed: 0, fuel: 1, temp: 70, wheelAngle: 0, braking: false, pressure: 0, turbo: 0, turboBar: 0,
    pitch: 0, roll: 0, heave: 0, scraping: false, downforce: { front: 0, rear: 0, total: 0 }, drag: 0,
    tcActive: false, absActive: false, escActive: false, mode: 'road',
    wheels: [0, 1, 2, 3].map(createWheel), sim: createSim(),
  };
}

/** Returns '' on success, or why Magnetic Mode cannot start. */
export function toggleMagnetic(car, tune) {
  if (car.mag) { car.mag = false; return ''; }
  if (!tune.magnetic) return 'Install magnetic wheels or suspension in the Garage';
  if ((car.energy ?? tune.capacity) < tune.capacity * 0.1) return 'Not enough energy';
  car.mag = true;
  return '';
}

const DEFAULT_TUNE = { power: 1, vmax: 340, brake: 1, grip: 0, height: 0, roll: 1, capacity: 100 };

/** Something outside (teleport, contact, a test) changed car.v: apply it to the body and the wheels. */
function sync(car) {
  const s = car.sim;
  if (Math.abs(car.v - s.seenV) < 1e-9) return;
  const now = Math.hypot(s.vx, s.vy), dir = car.reverse ? -1 : 1;
  if (now > 0.5 && car.v > 0) { const k = car.v / now; s.vx *= k; s.vy *= k; for (const w of car.wheels) w.omega *= k; }
  else {
    s.vx = car.v * dir; s.vy = 0; s.yaw = 0;
    for (const w of car.wheels) w.omega = s.vx / R;
    if (car.v > 0 && !car.reverse) while (car.gear < 6 && (s.vx / R) * SPEC.gears[car.gear - 1] * SPEC.finalDrive * (30 / Math.PI) > 6000) car.gear++;
  }
  s.seenV = car.v;
}

/** input: { throttle 0..1, brake 0..1, steer -1..1, handbrake, mode, custom, manual, wet, rain, sensitivity, tune }. */
export function stepCar(car, input, dt, assist = true, city = null) {
  const { throttle = 0, brake = 0, steer = 0, handbrake = false } = input;
  const tune = input.tune ?? DEFAULT_TUNE, cfg = setup(input.mode, input.custom);
  car.mode = cfg.id;
  car.energy = Math.min(car.energy ?? tune.capacity, tune.capacity);
  const on = car.mag && tune.magnetic && car.energy > 0, magW = on ? tune.magWheel : 0, magS = on ? tune.magSusp : 0;
  sync(car);
  const prev = car.v, ox = car.x, oz = car.z;
  const n = Math.max(1, Math.ceil(dt / SUBSTEP - 1e-6)), h = dt / n;
  car.scraping = false;
  for (let k = 0; k < n; k++) substep(car, { throttle, brake, steer, handbrake }, input, cfg, tune, magW, magS, h, city);

  const s = car.sim, speed = Math.hypot(s.vx, s.vy);
  car.v = s.seenV = speed;
  // energy (percent units of capacity): motors and levitation drain it, braking and coasting return it
  car.drain = (on ? 0.8 + magW * throttle * 2.2 + magS * 0.7 : 0) + (car.boost ? throttle * 4 : 0);
  car.regen = brake > 0 && prev > 1 ? Math.min(9, (prev * brake) / 4) : on || car.boost ? 0 : 0.7;
  car.energy = clamp(car.energy + (car.regen - car.drain) * dt, 0, tune.capacity);
  if (car.mag && car.energy <= 0) car.mag = false; // safe fallback to the standard system
  if (car.energy <= 0) car.boost = false;
  car.lift = damp(car.lift ?? 0, tune.height + magS * 0.09 * (1 - 0.55 * Math.min(1, speed / 60)), 4, dt);
  car.accel = (car.v - prev) / dt;
  car.braking = brake > 0 || handbrake;
  if (steer) { car.indicator = Math.sign(steer); car.indicatorT = 1.2; }
  else if ((car.indicatorT = Math.max(0, (car.indicatorT ?? 0) - dt)) === 0) car.indicator = 0;

  // Distance comes only from movement in the world.
  car.distance += Math.hypot(car.x - ox, car.z - oz);
  car.time += dt;
  car.maxSpeed = Math.max(car.maxSpeed, car.v);
  car.wheelAngle = car.wheels[0].angle;
  car.fuel = Math.max(0, car.fuel - (0.0000012 + (car.power ?? 0) * 2.2e-11) * dt * 20);
  stepEngineTemp(car, speed, dt);
  // body attitude for the renderer; angles are shown 1.6x so they read on screen
  car.roll = -s.body.roll * 1.6;
  car.pitch = -s.body.pitch * 1.6;
  car.heave = -s.body.z;
  return car;
}

function substep(car, ctl, input, cfg, tune, magW, magS, dt, city) {
  const s = car.sim, wheels = car.wheels, wet = input.wet ?? 0, rain = input.rain ?? 0;
  const speed = Math.hypot(s.vx, s.vy), dir = car.reverse ? -1 : 1;

  // ---- pedals ----
  const wanted = Math.pow(ctl.throttle, cfg.pedalExp);
  s.pedal += clamp(wanted - s.pedal, -20 * dt, cfg.pedalRate * dt);
  stepPressure(car, ctl.brake, dt);

  // ---- active aerodynamics ----
  const straight = Math.abs(car.steer) < 0.015 && ctl.throttle > 0.8 && speed > 55;
  car.airbrake = damp(car.airbrake ?? 0, ctl.brake > 0 && speed > 25 ? 1 : 0, 9, dt);
  const wingGoal = car.airbrake > 0.5 ? 1 : cfg.drs && straight ? cfg.wing * 0.3 : cfg.wing;
  car.aero = damp(car.aero ?? cfg.wing, wingGoal, 4, dt);
  const clearance = cfg.ride + (tune.height ?? 0) + magS * 0.02;
  const [fl, fr, rl, rr] = wheels;
  const aero = aeroForces(speed, car.aero, car.airbrake, clearance - (fl.compression + fr.compression) / 2, clearance - (rl.compression + rr.compression) / 2);
  car.downforce = { front: aero.front, rear: aero.rear, total: aero.front + aero.rear };
  car.drag = aero.drag;

  // ---- suspension and wheel loads ----
  const at = car.distance + s.vx * dt, bump = (d) => Math.sin(d * 1.7) * Math.sin(d * 0.43) * Math.min(speed / 40, 1) * 0.0035;
  const stiff = 1 / Math.sqrt(tune.roll || 1);
  stepSuspension(s.body, wheels, { stiffness: cfg.stiffness * stiff, damping: cfg.damping * stiff, arb: cfg.arb * stiff }, s.ax, s.ay, aero, [bump(at), bump(at - L)], dt);

  // ---- grip under each wheel ----
  const sinH = Math.sin(car.heading), cosH = Math.cos(car.heading);
  const upgrade = 1 + ((tune.grip ?? 0) + magW * 0.7 + magS * 0.6) / 15;
  let muSum = 0;
  wheels.forEach((w, i) => {
    w.puddle = wet > 0.12 ? puddleAt(car.x + sinH * WHEEL_X[i] + cosH * WHEEL_Y[i], car.z - cosH * WHEEL_X[i] + sinH * WHEEL_Y[i], wet) : 0;
    w.mu = loadMu(TYRE.mu * (i >= 2 ? TYRE.rearMu : 1), w.load) * surfaceGrip(wet, rain, w.puddle, speed) * tempGrip(w.temp) * wearGrip(w.wear) * upgrade;
    muSum += w.mu / 4;
  });

  // ---- steering: the driver's hands, speed-sensitive lock, self-aligning castor ----
  const sens = input.sensitivity ?? 1, freq = cfg.steerFreq * (ctl.steer ? 1 : 0.7 + 0.6 * Math.min(1, speed / 40));
  s.wheelV = clamp(s.wheelV + (freq * freq * (ctl.steer - car.wheel) - 2 * freq * s.wheelV) * dt, -cfg.steerRate, cfg.steerRate);
  car.wheel = clamp(car.wheel + s.wheelV * dt, -1, 1);
  const reach = muSum * (G + car.downforce.total / SPEC.mass) * 0.9;
  const beta = speed > 4 ? Math.atan2(s.vy, Math.abs(s.vx)) : 0;
  let lock = Math.atan((L * reach) / Math.max(1, speed * speed)) + 0.01 + 0.04 / (1 + (speed * speed) / 625); // grip-limited, plus slip allowance
  if (ctl.steer * beta > 0) lock += Math.abs(beta); // extra lock for counter-steering a slide
  lock = Math.min(SPEC.maxLock, lock * cfg.steerGain * sens);
  const slideAngle = speed > 4 ? Math.atan2(s.vy + s.yaw * SPEC.cgToFront, Math.abs(s.vx)) : 0;
  const castor = ctl.steer ? 0 : clamp((Math.abs(beta) - 0.02) / 0.08, 0, 1) * 0.8;
  const goal = clamp(car.wheel * (0.5 + 0.5 * Math.abs(car.wheel)) * lock + castor * slideAngle * dir, -SPEC.maxLock, SPEC.maxLock);
  car.steer = damp(car.steer, goal, 25, dt);
  const angles = ackermann(car.steer);

  // ---- electronic aids ----
  let cut = 1;
  const esc = [0, 0, 0, 0];
  car.escActive = false;
  if (cfg.esc && !ctl.handbrake && s.vx > 8) {
    const most = (0.95 * reach) / s.vx;
    const ref = clamp((s.vx * Math.tan(car.steer)) / (L * (1 + (s.vx * s.vx) / 2500)), -most, most);
    const err = s.yaw - ref, dead = cfg.esc > 1 ? 0.07 : 0.12, slipMax = cfg.esc > 1 ? 0.07 : 0.11;
    const over = (Math.abs(s.yaw) > Math.abs(ref) && err * s.yaw > 0) || Math.abs(beta) > slipMax;
    const excess = Math.max(Math.abs(err) - dead, Math.abs(beta) - slipMax);
    if (excess > 0) {
      car.escActive = true;
      const torque = Math.min(3000, excess * 14000);
      if (over) { esc[err > 0 ? 0 : 1] = torque; cut = clamp(1 - excess * 6, 0.2, 1); } // brake the outer front
      else esc[ref > 0 ? 3 : 2] = torque * 0.6; // understeer: brake the inner rear
    }
  }
  car.tcActive = false;
  if (cfg.tc) {
    const limit = [0, 0.24, 0.17, 0.12][cfg.tc] * (cfg.split ? 1 : 1.1);
    const worst = Math.max(...wheels.map((w) => w.slipRatio * dir));
    s.tcCut = clamp(s.tcCut + (worst > limit && speed + Math.abs(wheels[2].omega * R) > 1 ? -(worst - limit) * 40 - 1 : 3) * dt, 0.08, 1);
    car.tcActive = s.tcCut < 0.97 && s.pedal > 0.05;
  } else s.tcCut = 1;

  // ---- drivetrain ----
  autoShift(car, s.pedal, speed, cfg, input.manual, dt);
  stepTurbo(car, s.pedal, dt);
  car.turboBar = car.turbo * BOOST_BAR;
  const vmax = car.reverse ? 30 / 3.6 : tune.vmax / 3.6;
  const governor = clamp((vmax - speed) * 1.5, 0, 1);
  const gain = tune.power * (car.boost ? 1.2 : 1) * (1 + magW * 0.14) * governor * cut * s.tcCut * (car.fuel > 0 ? 1 : 0);
  const torques = driveTorques(car, wheels, s.pedal, gain, cfg.split, cfg.diffLock, dt);

  // ---- tyres and wheel rotation ----
  let FX = 0, FY = 0, MZ = 0;
  car.absActive = false;
  wheels.forEach((w, i) => {
    const d = i < 2 ? angles[i] : 0, cd = Math.cos(d), sd = Math.sin(d);
    const px = s.vx - s.yaw * WHEEL_Y[i], py = s.vy + s.yaw * WHEEL_X[i];
    const vl = px * cd + py * sd, vt = -px * sd + py * cd, ref = Math.max(Math.abs(vl), 3);
    w.slipAngle += (Math.atan2(vt, ref) - w.slipAngle) * Math.min(1, (dt * Math.max(speed, 6)) / TYRE.relaxation);
    const peak = anglePeak(i >> 1, w.load);
    w.slipRatio = (w.omega * R - vl) / ref;
    const first = tyreForce(w.load, w.mu, w.slipRatio, w.slipAngle, peak);

    // wheel: implicit in the tyre's slip stiffness, so it stays stable at any speed
    const inertia = SPEC.wheelInertia + (SPEC.engineInertia * (SPEC.gears[car.gear - 1] * SPEC.finalDrive) ** 2) / 4 * (i < 2 ? cfg.split : 1 - cfg.split);
    const slope = (w.mu * w.load * 2.9) / TYRE.slipPeak;
    const soft = 1 + (dt * R * R * slope) / (ref * inertia);
    w.omega += (dt * (torques.drive[i] - R * first.fx)) / inertia / soft;
    const braking = brakeTorque(car, w, i, cfg, tune.brake, ctl.handbrake, speed, dt) + esc[i];
    const stop = (dt * (braking + torques.brake[i])) / inertia / soft;
    heatBrake(w, braking, speed, dt);
    w.omega = Math.abs(w.omega) <= stop ? 0 : w.omega - Math.sign(w.omega) * stop;
    if (car.pressure > 0.05 && w.abs < 0.95) car.absActive = true;

    w.slipRatio = clamp((w.omega * R - vl) / ref, -1.5, 4);
    const t = tyreForce(w.load, w.mu, w.slipRatio, w.slipAngle, peak);
    w.usage = t.usage; w.fx = t.fx; w.fy = t.fy;
    w.locked = w.slipRatio < -0.5 && speed > 3;
    w.spinning = w.slipRatio * dir > 0.3;
    heatTyre(w, Math.abs(t.fx * (w.omega * R - vl)) + Math.abs(t.fy * vt), speed, wet, dt);
    w.angle = (w.angle + w.omega * dt) % (Math.PI * 2);

    const rolling = -SPEC.rolling * w.load * Math.tanh(vl * 2), fx = t.fx + rolling;
    const bx = fx * cd - t.fy * sd, by = fx * sd + t.fy * cd;
    FX += bx; FY += by; MZ += WHEEL_X[i] * by - WHEEL_Y[i] * bx;
  });

  // ---- rigid body ----
  const drag = speed > 0 ? car.drag / speed : 0;
  s.ax = (FX - drag * s.vx) / SPEC.mass - G * car.slope;
  s.ay = (FY - drag * s.vy) / SPEC.mass;
  const vx = s.vx + (s.ax + s.yaw * s.vy) * dt, vy = s.vy + (s.ay - s.yaw * s.vx) * dt;
  s.vx = vx; s.vy = vy;
  s.yaw += (MZ / SPEC.inertia.yaw) * dt;
  if (Math.hypot(vx, vy) < 0.12 && Math.abs(s.yaw) < 0.15 && (s.pedal < 0.02 || ctl.brake > 0)) {
    s.vx = s.vy = s.yaw = s.ax = s.ay = 0;
    for (const w of wheels) w.omega = 0;
  }
  car.yaw = s.yaw;
  car.latAccel = s.ay;
  car.heading += s.yaw * dt;
  const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
  car.x += (s.vx * sh + s.vy * ch) * dt;
  car.z += (-s.vx * ch + s.vy * sh) * dt;
  if (city) hitWalls(car, city, dt);
}

/** Ackermann: the inner front wheel turns more. Returns [left, right]; positive = right. */
export function ackermann(steer) {
  if (Math.abs(steer) < 1e-4) return [steer, steer];
  const r = SPEC.wheelbase / Math.tan(steer);
  return [Math.atan(SPEC.wheelbase / (r + SPEC.track / 2)), Math.atan(SPEC.wheelbase / (r - SPEC.track / 2))];
}

/** Barriers at both sides of the street: an inelastic impact with scraping friction and a yaw impulse. */
function hitWalls(car, city, dt) {
  const s = car.sim, [u, v] = city.unwarp(car.x, car.z);
  const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
  const reach = Math.abs(ch) * SPEC.halfWidth + Math.abs(sh) * SPEC.halfLength;
  const road = city.constrain(u, v, car.y, reach);
  car.y = road.y;
  if (!road.hit) return;
  [car.x, car.z] = city.warp(road.u, road.v);
  car.scraping = true;
  const side = Math.sign(u - road.u);
  let X = s.vx * sh + s.vy * ch, Z = -s.vx * ch + s.vy * sh;
  const into = X * side;
  if (into > 0) {
    X = -0.2 * X;
    Z *= 1 - Math.min(0.35, into * 0.025);
    s.yaw -= Math.sin(car.heading) * Math.sign(ch || 1) * Math.min(3, into * 0.25); // the nose is pushed parallel to the barrier
  }
  Z *= 1 - 0.35 * dt;
  s.yaw *= 1 - Math.min(1, 4 * dt);
  s.vx = X * sh - Z * ch;
  s.vy = X * ch + Z * sh;
}

/** Share of the downforce on the front axle, null while there is none. */
export const aeroBalance = (car) => (car.downforce.total > 50 ? car.downforce.front / car.downforce.total : null);
