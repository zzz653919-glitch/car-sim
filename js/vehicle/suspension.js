// Sprung body (heave, pitch, roll) on four independent springs, dampers and two anti-roll bars.
// Signs: z down, pitch nose-down, roll right-side-down are positive; wheel order FL, FR, RL, RR.
import { clamp } from '../math.js';
import { SPEC, G } from './params.js';

const L = SPEC.wheelbase, a = SPEC.cgToFront, b = SPEC.cgToRear, half = SPEC.track / 2;
export const WHEEL_X = [a, a, -b, -b], WHEEL_Y = [-half, half, -half, half];
export const SPRUNG = SPEC.mass - 4 * SPEC.unsprung;
export const STATIC_SPRING = WHEEL_X.map((x) => (SPRUNG * G * (x > 0 ? b : a)) / L / 2);

export const createBody = () => ({ z: 0, vz: 0, pitch: 0, vp: 0, roll: 0, vr: 0 });

/**
 * ax/ay: body accelerations (forward/right). aero: {front, rear}. road: bump height under each axle.
 * Writes load, compression and spring force to each wheel.
 */
export function stepSuspension(body, wheels, tune, ax, ay, aero, road, dt) {
  const comp = [], rate = [];
  for (let i = 0; i < 4; i++) {
    comp[i] = body.z + body.pitch * WHEEL_X[i] + body.roll * WHEEL_Y[i] + road[i >> 1];
    rate[i] = (comp[i] - wheels[i].compression) / dt;
    wheels[i].compression = comp[i];
  }
  let sum = 0, mp = 0, mr = 0;
  for (let i = 0; i < 4; i++) {
    const axle = i >> 1, other = i ^ 1;
    const stop = Math.abs(comp[i]) > SPEC.travel ? (comp[i] - Math.sign(comp[i]) * SPEC.travel) * SPEC.bumpStop : 0;
    const damper = clamp(rate[i], -1.5, 1.5) * (rate[i] > 0 ? SPEC.bump : SPEC.rebound) * tune.damping;
    const force = Math.max(0, STATIC_SPRING[i] + comp[i] * SPEC.spring[axle] * tune.stiffness + stop + damper + (comp[i] - comp[other]) * SPEC.arb[axle] * tune.arb);
    const extra = force - STATIC_SPRING[i];
    sum += extra; mp += extra * WHEEL_X[i]; mr += extra * WHEEL_Y[i];
    // geometric transfer goes through the links, not the springs
    const long = ((axle ? 1 : -1) * SPEC.mass * ax * SPEC.antiHeight) / L / 2;
    const lat = ((WHEEL_Y[i] < 0 ? 1 : -1) * SPEC.mass * (axle ? a : b) / L * ay * SPEC.rollCentre) / SPEC.track;
    wheels[i].load = Math.max(0, force + SPEC.unsprung * G + long + lat);
  }
  body.vz += ((aero.front + aero.rear - sum) / SPRUNG) * dt;
  body.vp += ((-SPRUNG * ax * (SPEC.cgHeight - SPEC.antiHeight) + aero.front * a - aero.rear * b - mp) / SPEC.inertia.pitch) * dt;
  body.vr += ((-SPRUNG * ay * (SPEC.cgHeight - SPEC.rollCentre) - mr) / SPEC.inertia.roll) * dt;
  body.z = clamp(body.z + body.vz * dt, -0.1, 0.1);
  body.pitch = clamp(body.pitch + body.vp * dt, -0.08, 0.08);
  body.roll = clamp(body.roll + body.vr * dt, -0.09, 0.09);
}
