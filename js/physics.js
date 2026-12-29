// Player vehicle: engine, gearbox, drag, brakes, steering and body suspension.
import { clamp, damp } from './math.js';
import { LANE, laneCenter, LANES, HALF } from './city.js';

export const SPEC = {
  mass: 1480, wheelR: 0.36, wheelbase: 2.75, track: 1.8, halfWidth: 1.05, grip: 10, finalDrive: 3.3, gears: [3.6, 2.15, 1.48, 1.12, 0.9, 0.74],
  idle: 800, redline: 7000, dragK: 0.39, rolling: 0.013, brakeDecel: 11.5, handbrakeDecel: 6.5, vmax: 340 / 3.6, power: 1.75,
};

export function createCar() {
  return {
    x: 0, z: 0, y: 0, slope: 0, heading: 0, reverse: false, v: 0, accel: 0, latAccel: 0, steer: 0, gear: 1, rpm: SPEC.idle,
    shift: 0, distance: 0, time: 0, maxSpeed: 0, fuel: 1, temp: 20, wheelAngle: 0, braking: false,
    pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0, scraping: false,
  };
}

const torque = (rpm) => (rpm >= SPEC.redline ? 0 : rpm < 2000 ? 240 + (rpm - 800) * 0.075 : rpm < 5200 ? 330 : 330 - (rpm - 5200) * 0.055);
const rpmFor = (v, gear) => (v / (2 * Math.PI * SPEC.wheelR)) * 60 * SPEC.gears[gear - 1] * SPEC.finalDrive;

/** Returns '' on success, or why Magnetic Mode cannot start. */
export function toggleMagnetic(car, tune) {
  if (car.mag) { car.mag = false; return ''; }
  if (!tune.magnetic) return 'Install magnetic wheels or suspension in the Garage';
  if ((car.energy ?? tune.capacity) < tune.capacity * 0.1) return 'Not enough energy';
  car.mag = true;
  return '';
}

/** input: { throttle 0..1, brake 0..1, steer -1..1, handbrake bool }. */
export function stepCar(car, input, dt, assist = true, city = null) {
  const { throttle = 0, brake = 0, steer = 0, handbrake = false } = input;
  const tune = input.tune ?? { power: 1, vmax: 340, brake: 1, grip: 0, height: 0, roll: 1, capacity: 100 };
  car.energy = Math.min(car.energy ?? tune.capacity, tune.capacity);
  const on = car.mag && tune.magnetic && car.energy > 0, wheels = on ? tune.magWheel : 0, susp = on ? tune.magSusp : 0;
  car.shift = Math.max(0, car.shift - dt);
  const up = 2600 + throttle * 3500, down = 1300 + throttle * 1700;
  if (car.reverse) car.gear = 1;
  else if (car.shift === 0) {
    if (car.gear < 6 && rpmFor(car.v, car.gear) > up) { car.gear++; car.shift = 0.28; }
    else if (car.gear > 1 && rpmFor(car.v, car.gear) < down) { car.gear--; car.shift = 0.2; }
  }
  const slip = car.gear === 1 ? SPEC.idle + throttle * 2200 : SPEC.idle; // torque converter
  const target = Math.min(SPEC.redline, Math.max(slip, rpmFor(car.v, car.gear)));
  car.rpm = damp(car.rpm, target, 14, dt);

  let drive = 0;
  const vmax = car.reverse ? 30 / 3.6 : tune.vmax / 3.6;
  if (throttle > 0 && !car.shift && car.v < vmax && car.fuel > 0) {
    drive = (torque(target) * throttle * SPEC.gears[car.gear - 1] * SPEC.finalDrive * 0.88) / SPEC.wheelR;
    drive = Math.min(drive * SPEC.power * tune.power * (car.boost ? 1.2 : 1) * (1 + wheels * 0.14), SPEC.mass * (10.5 + (car.boost ? 1 : 0) + wheels * 1.4)); // traction limit
  }
  const moving = car.v > 0;
  const resist = moving ? SPEC.dragK * car.v * car.v + SPEC.rolling * SPEC.mass * 9.81 + (throttle ? 0 : 500 + car.v * 9) : 0;
  const stopping = brake * SPEC.brakeDecel * tune.brake + brake * car.v * car.v * 0.00045 /* airbrake */ + (handbrake ? SPEC.handbrakeDecel : 0);
  const prev = car.v;
  const grade = 9.81 * car.slope * (car.reverse ? -1 : 1); // hills pull the car back
  let v = car.v + ((drive - resist) / SPEC.mass - stopping * (input.grip ?? 1) - (moving || drive > 0 ? grade : 0)) * dt;
  if (v < 0.04 && (stopping > 0 || throttle === 0)) v = 0;
  car.v = clamp(v, 0, tune.vmax / 3.6);
  // energy (percent units of capacity): motors and levitation drain it, braking and coasting return it
  car.drain = (on ? 0.8 + wheels * throttle * 2.2 + susp * 0.7 : 0) + (car.boost ? throttle * 4 : 0);
  car.regen = (brake > 0 && prev > 1 ? Math.min(9, (prev * brake) / 4) : on || car.boost ? 0 : 0.7);
  car.energy = clamp(car.energy + (car.regen - car.drain) * dt, 0, tune.capacity);
  if (car.mag && car.energy <= 0) car.mag = false; // safe fallback to the standard system
  if (car.energy <= 0) car.boost = false;
  car.aero = damp(car.aero ?? 0, clamp((car.v - 22) / 50, 0, 1), 3, dt); // active aerodynamics
  car.airbrake = damp(car.airbrake ?? 0, brake > 0 && car.v > 25 ? 1 : 0, 9, dt);
  // ride height: levitation lifts the body, and sits lower again as speed rises
  car.lift = damp(car.lift ?? 0, tune.height + susp * 0.09 * (1 - 0.55 * Math.min(1, car.v / 60)), 4, dt);
  car.accel = (car.v - prev) / dt;
  car.braking = brake > 0 || handbrake;

  // Steering: the driver's hands move at a limited rate, lock shrinks with speed, tyres limit cornering.
  const sens = input.sensitivity ?? 1, rate = (steer ? 2.4 : 3.6) * dt;
  car.wheel = (car.wheel ?? 0) + clamp(steer - (car.wheel ?? 0), -rate, rate);
  const grip = SPEC.grip + Math.min(3, car.v * car.v * 0.0004) /* downforce */ + tune.grip + wheels * 0.7 + susp * 0.6 - brake * 2 + (handbrake ? 0.5 : 0); // braking loads the tyres
  const lock = Math.min(0.52, Math.atan((SPEC.wheelbase * grip * 0.75) / Math.max(1, car.v * car.v))) * sens;
  car.steer = damp(car.steer, car.wheel * (0.45 + 0.55 * Math.abs(car.wheel)) * lock, 10, dt);
  const dir = car.reverse ? -1 : 1, limit = grip / Math.max(car.v, 1);
  car.yaw = damp(car.yaw ?? 0, clamp((dir * car.v * Math.tan(car.steer)) / SPEC.wheelbase, -limit, limit), 9 + wheels * 3, dt); // yaw inertia; torque vectoring sharpens it
  car.heading += car.yaw * dt;
  car.latAccel = car.v * car.yaw * dir;
  if (steer) { car.indicator = Math.sign(steer); car.indicatorT = 1.2; }
  else if ((car.indicatorT = Math.max(0, (car.indicatorT ?? 0) - dt)) === 0) car.indicator = 0;

  const ox = car.x, oz = car.z;
  car.x += Math.sin(car.heading) * car.v * dir * dt;
  car.z -= Math.cos(car.heading) * car.v * dir * dt;
  car.scraping = false;
  if (city) followRoad(car, city, steer, assist, dt);

  // Distance comes only from movement in the world.
  car.distance += Math.hypot(car.x - ox, car.z - oz);
  car.time += dt;
  car.maxSpeed = Math.max(car.maxSpeed, car.v);
  car.wheelAngle = (car.wheelAngle + ((dir * car.v) / SPEC.wheelR) * dt) % (Math.PI * 2);
  car.fuel = Math.max(0, car.fuel - (0.0000012 + drive * car.v * 2.2e-11) * dt * 20);
  car.temp = damp(car.temp, 90 + throttle * 8 - Math.min(car.v, 40) * 0.1, 0.035, dt);

  // Sprung body: squat, dive and roll.
  const spring = (p, pv, goal) => { car[pv] += ((goal - car[p]) * 90 - car[pv] * 11) * dt; car[p] += car[pv] * dt; };
  const calm = tune.roll * (susp ? 0.6 : 1);
  spring('pitch', 'pitchV', calm * clamp(car.accel * dir * 0.0042, -0.045, 0.03));
  spring('roll', 'rollV', calm * clamp(car.latAccel * 0.0062, -0.05, 0.05));
  spring('heave', 'heaveV', calm * Math.sin(car.distance * 1.7) * Math.sin(car.distance * 0.43) * Math.min(car.v / 40, 1) * 0.012);
  return car;
}

/** Ackermann: the inner front wheel turns more. Returns [left, right]; positive = right. */
export function ackermann(steer) {
  if (Math.abs(steer) < 1e-4) return [steer, steer];
  const R = SPEC.wheelbase / Math.tan(steer);
  return [Math.atan(SPEC.wheelbase / (R + SPEC.track / 2)), Math.atan(SPEC.wheelbase / (R - SPEC.track / 2))];
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Keep the car on the street network: kerbs, barriers, ramps and steering assist. */
function followRoad(car, city, steer, assist, dt) {
  const [u, v] = city.unwarp(car.x, car.z);
  const road = city.constrain(u, v, car.y, SPEC.halfWidth);
  const most = Math.min(0.35, 5.5 / Math.max(car.v, 1)); // sideways speed stays below 5.5 m/s
  car.heading = clamp(wrap(car.heading), -most, most);
  const edge = Math.abs(road.u) - (HALF - SPEC.halfWidth - 1.2); // ease away from the kerb
  if (edge > 0 && car.heading * road.u > 0) car.heading *= Math.exp(-edge * 3 * dt); // the street only goes forward
  if (road.hit) {
    [car.x, car.z] = city.warp(road.u, road.v);
    car.scraping = true;
    car.heading *= Math.exp(-7 * dt);
    car.v = Math.max(0, car.v - (1 + car.v * 0.25) * dt);
  } else if (assist && !steer && car.v > 1 && !car.reverse) { // hold the nearest lane centre
    const center = clamp((Math.floor(u / LANE) + 0.5) * LANE, laneCenter(0), laneCenter(LANES - 1));
    car.heading += (Math.atan((center - road.u) / 20) - car.heading) * (1 - Math.exp(-2 * dt));
  }
  const ahead = city.height(road.axis, road.line, (road.axis === 'u' ? road.u : road.v) + 1);
  const rise = ahead - road.y, facing = road.axis === 'u' ? Math.sin(car.heading) : Math.cos(car.heading);
  car.slope = rise * facing;
  car.y = road.y;
}
