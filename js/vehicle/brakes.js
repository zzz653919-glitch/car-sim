// Hydraulic pressure, front/rear balance, disc temperature, fade and per-wheel ABS.
import { clamp, damp } from '../math.js';
import { SPEC, AMBIENT } from './params.js';

/** Carbon discs: slightly weak when cold, fading above 700 °C. */
export const fade = (t) => (t < 150 ? 0.93 + 0.07 * clamp((t - AMBIENT) / 128, 0, 1) : 1 - 0.4 * clamp((t - 700) / 350, 0, 1));

export function stepPressure(car, pedal, dt) { car.pressure = damp(car.pressure, pedal, pedal > car.pressure ? 18 : 28, dt); }

/** Brake torque capacity for wheel i; ABS releases a wheel that is about to lock. */
export function brakeTorque(car, w, i, tune, gain, handbrake, speed, dt) {
  if (tune.abs && speed > 3 && !handbrake) w.abs = clamp(w.abs + (w.slipRatio < -0.13 ? -14 : 7) * dt, 0.15, 1);
  else w.abs = 1;
  const share = i < 2 ? tune.bias / 2 : (1 - tune.bias) / 2;
  return car.pressure * SPEC.brakeTorque * gain * share * fade(w.brakeTemp) * w.abs + (handbrake && i >= 2 ? SPEC.handbrakeTorque / 2 : 0);
}

export function heatBrake(w, torque, speed, dt) {
  const power = Math.abs(torque * w.omega);
  w.brakeTemp += (power / 5500 - (0.018 + 0.0012 * speed) * (w.brakeTemp - AMBIENT)) * dt;
  w.brakeTemp = clamp(w.brakeTemp, AMBIENT, 1200);
}
