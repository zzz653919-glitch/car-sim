// Turbocharged engine, 6-speed gearbox (automatic or manual) and AWD with limited-slip differentials.
import { clamp, damp } from '../math.js';
import { SPEC, AMBIENT } from './params.js';

const CURVE = [[800, 380], [2000, 600], [3000, 800], [5000, 830], [6000, 800], [7000, 700]]; // N·m at full boost
export function engineTorque(rpm, boost = 1) {
  let i = 1;
  while (i < CURVE.length - 1 && rpm > CURVE[i][0]) i++;
  const [r0, t0] = CURVE[i - 1], [r1, t1] = CURVE[i];
  return (t0 + (t1 - t0) * clamp((rpm - r0) / (r1 - r0), 0, 1)) * (0.62 + 0.38 * boost);
}
export const BOOST_BAR = 1.6;
export const ratioOf = (gear) => SPEC.gears[gear - 1] * SPEC.finalDrive;
export const rpmAt = (omega, gear) => (Math.abs(omega) * ratioOf(gear) * 60) / (2 * Math.PI);

/** Manual shift request (+1 / -1). Returns '' or why it was refused. */
export function shiftGear(car, direction) {
  if (car.reverse) return 'In reverse';
  const next = car.gear + direction;
  if (next < 1 || next > SPEC.gears.length || car.shift > 0) return ' ';
  if (direction < 0 && rpmAt(car.v / SPEC.wheelR, next) > SPEC.redline) return 'Too fast for that gear';
  car.gear = next;
  car.shift = car.shiftTime ?? 0.15;
  return '';
}

export function autoShift(car, throttle, speed, tune, manual, dt) {
  car.shift = Math.max(0, car.shift - dt);
  car.shiftTime = tune.shift;
  if (car.reverse) { car.gear = 1; return; }
  if (manual || car.shift > 0) return;
  const rpm = rpmAt(speed / SPEC.wheelR, car.gear), up = 2600 + throttle * 4000, down = 1300 + throttle * 2200;
  if (car.gear < 6 && rpm > up) { car.gear++; car.shift = tune.shift; }
  else if (car.gear > 1 && rpm < down) { car.gear--; car.shift = tune.shift; }
}

/** Turbo spools slowly at low rpm (lag) and drops quickly off throttle. */
export function stepTurbo(car, throttle, dt) {
  const goal = throttle * clamp((car.rpm - 1500) / 2000, 0, 1);
  const lag = goal > car.turbo ? 0.22 + 0.9 * clamp((4000 - car.rpm) / 3000, 0, 1) : 0.12;
  car.turbo = damp(car.turbo, goal, 1 / lag, dt);
}

/** Drive torque and engine-braking torque at each wheel [FL, FR, RL, RR]. */
export function driveTorques(car, wheels, throttle, gain, split, diffLock, dt) {
  const omega = (wheels[0].omega + wheels[1].omega) * 0.5 * split + (wheels[2].omega + wheels[3].omega) * 0.5 * (1 - split);
  const wheelRpm = rpmAt(omega, car.gear), launch = SPEC.idle + throttle * 2600; // clutch slips below launch rpm
  car.rpm = damp(car.rpm, Math.min(SPEC.redline, Math.max(launch, wheelRpm)), 22, dt);
  let engine = 0;
  if (!car.shift && wheelRpm < SPEC.redline) engine = engineTorque(car.rpm, car.turbo) * throttle * gain;
  const total = engine * ratioOf(car.gear) * SPEC.efficiency * (car.reverse ? -1 : 1);
  car.power = engine * car.rpm * (Math.PI / 30); // W at the crank
  const closed = throttle < 0.05 && wheelRpm > SPEC.idle + 300 ? (50 + car.rpm * 0.016) * ratioOf(car.gear) : 0;
  const axle = [total * split, total * (1 - split)];
  // centre coupling moves torque towards the slower axle
  const couple = clamp(120 * ((wheels[2].omega + wheels[3].omega - wheels[0].omega - wheels[1].omega) / 2), -0.25 * Math.abs(total), 0.25 * Math.abs(total));
  if (split > 0) { axle[0] += couple; axle[1] -= couple; }
  const drive = [0, 0, 0, 0], brake = [0, 0, 0, 0];
  for (let k = 0; k < 2; k++) {
    const L = 2 * k, R = L + 1, limit = diffLock * (Math.abs(axle[k]) + 250);
    const lock = clamp(250 * (wheels[L].omega - wheels[R].omega), -limit, limit);
    drive[L] = axle[k] / 2 - lock / 2;
    drive[R] = axle[k] / 2 + lock / 2;
    brake[L] = brake[R] = (closed * (k ? 1 - split : split)) / 2;
  }
  return { drive, brake };
}

/** Coolant temperature from engine heat against radiator airflow and a thermostat. */
export function stepEngineTemp(car, speed, dt) {
  const thermostat = clamp((car.temp - 75) / 15, 0.08, 1);
  const heat = 9000 + (car.power ?? 0) * 0.45, out = (car.temp - AMBIENT) * (600 + 22 * speed) * thermostat;
  car.temp += ((heat - out) / 90000) * dt;
}
