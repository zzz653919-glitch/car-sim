// Player vehicle: engine, gearbox, drag, brakes, steering and body suspension.
import { clamp, damp } from './math.js';
import { centerX, roadHeading, ROAD } from './config.js';

export const SPEC = {
  mass: 1550, wheelR: 0.34, wheelbase: 2.8, finalDrive: 3.7, gears: [3.6, 2.15, 1.48, 1.12, 0.9, 0.74],
  idle: 800, redline: 7000, dragK: 0.39, rolling: 0.013, brakeDecel: 9.6, handbrakeDecel: 6.5, vmax: 240 / 3.6,
};

export function createCar() {
  return {
    x: centerX(0), z: 0, heading: roadHeading(0), v: 0, accel: 0, latAccel: 0, steer: 0, gear: 1, rpm: SPEC.idle,
    shift: 0, distance: 0, time: 0, maxSpeed: 0, fuel: 1, temp: 20, wheelAngle: 0, braking: false,
    pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0, scraping: false,
  };
}

const torque = (rpm) => (rpm >= SPEC.redline ? 0 : rpm < 2000 ? 240 + (rpm - 800) * 0.075 : rpm < 5200 ? 330 : 330 - (rpm - 5200) * 0.055);
const rpmFor = (v, gear) => (v / (2 * Math.PI * SPEC.wheelR)) * 60 * SPEC.gears[gear - 1] * SPEC.finalDrive;

/** input: { throttle 0..1, brake 0..1, steer -1..1, handbrake bool }. */
export function stepCar(car, input, dt, assist = true) {
  const { throttle = 0, brake = 0, steer = 0, handbrake = false } = input;
  car.shift = Math.max(0, car.shift - dt);
  const up = 2600 + throttle * 3500, down = 1300 + throttle * 1700;
  if (car.shift === 0) {
    if (car.gear < 6 && rpmFor(car.v, car.gear) > up) { car.gear++; car.shift = 0.28; }
    else if (car.gear > 1 && rpmFor(car.v, car.gear) < down) { car.gear--; car.shift = 0.2; }
  }
  const slip = car.gear === 1 ? SPEC.idle + throttle * 2200 : SPEC.idle; // torque converter
  const target = Math.min(SPEC.redline, Math.max(slip, rpmFor(car.v, car.gear)));
  car.rpm = damp(car.rpm, target, 14, dt);

  let drive = 0;
  if (throttle > 0 && !car.shift && car.v < SPEC.vmax && car.fuel > 0) {
    drive = (torque(target) * throttle * SPEC.gears[car.gear - 1] * SPEC.finalDrive * 0.88) / SPEC.wheelR;
    drive = Math.min(drive, SPEC.mass * 7.2); // traction limit
  }
  const moving = car.v > 0;
  const resist = moving ? SPEC.dragK * car.v * car.v + SPEC.rolling * SPEC.mass * 9.81 + (throttle ? 0 : 500 + car.v * 9) : 0;
  const stopping = brake * SPEC.brakeDecel + (handbrake ? SPEC.handbrakeDecel : 0);
  const prev = car.v;
  let v = car.v + ((drive - resist) / SPEC.mass - stopping) * dt;
  if (v < 0.04 && (stopping > 0 || throttle === 0)) v = 0;
  car.v = clamp(v, 0, SPEC.vmax);
  car.accel = (car.v - prev) / dt;
  car.braking = brake > 0 || handbrake;

  // Steering: less lock at speed so grip is never exceeded.
  const lock = Math.min(0.55, Math.atan((SPEC.wheelbase * (handbrake ? 6 : 4.8)) / Math.max(1, car.v * car.v)));
  car.steer = damp(car.steer, steer * lock, steer ? 5 : 8, dt);
  const yawRate = (car.v * Math.tan(car.steer)) / SPEC.wheelbase;
  car.heading += yawRate * dt;
  const road = roadHeading(-car.z);
  if (assist && !steer && car.v > 1) car.heading = damp(car.heading, road, 1.3, dt);
  car.heading = clamp(car.heading, road - 0.6, road + 0.6);
  car.latAccel = car.v * yawRate;

  const ox = car.x, oz = car.z;
  car.x += Math.sin(car.heading) * car.v * dt;
  car.z -= Math.cos(car.heading) * car.v * dt;

  // Guard rails
  const limit = ROAD.halfWidth - 0.75, offset = car.x - centerX(-car.z);
  car.scraping = Math.abs(offset) > limit;
  if (car.scraping) {
    car.x = centerX(-car.z) + Math.sign(offset) * limit;
    car.heading = damp(car.heading, roadHeading(-car.z), 10, dt);
    car.v = Math.max(0, car.v - (1 + car.v * 0.12) * dt);
  }

  // Distance comes only from movement in the world.
  car.distance += Math.hypot(car.x - ox, car.z - oz);
  car.time += dt;
  car.maxSpeed = Math.max(car.maxSpeed, car.v);
  car.wheelAngle = (car.wheelAngle + (car.v / SPEC.wheelR) * dt) % (Math.PI * 2);
  car.fuel = Math.max(0, car.fuel - (0.0000012 + drive * car.v * 2.2e-11) * dt * 20);
  car.temp = damp(car.temp, 90 + throttle * 8 - Math.min(car.v, 40) * 0.1, 0.035, dt);

  // Sprung body: squat, dive and roll.
  const spring = (p, pv, goal) => { car[pv] += ((goal - car[p]) * 90 - car[pv] * 11) * dt; car[p] += car[pv] * dt; };
  spring('pitch', 'pitchV', clamp(car.accel * 0.0042, -0.045, 0.03));
  spring('roll', 'rollV', clamp(car.latAccel * 0.0062, -0.05, 0.05));
  spring('heave', 'heaveV', Math.sin(car.distance * 1.7) * Math.sin(car.distance * 0.43) * Math.min(car.v / 40, 1) * 0.012);
  return car;
}
