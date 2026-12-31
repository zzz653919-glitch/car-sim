// Tyre: combined-slip "magic formula" on normalised slip, load sensitivity, temperature and wear.
import { clamp } from '../math.js';
import { AMBIENT } from './params.js';

export const TYRE = { mu: 1.6, nominalLoad: 3600, loadSens: 0.11, shapeC: 1.4, slipPeak: 0.11, anglePeak: [0.12, 0.11], rearMu: 1.07, relaxation: 0.3 };
const B = Math.tan(Math.PI / (2 * TYRE.shapeC)); // puts the force peak at normalised slip 1

/** 1 at 90 °C, less when cold or overheated. */
export const tempGrip = (t) => clamp(1 - 0.00003 * (t - 90) * (t - 90), 0.8, 1);
export const wearGrip = (w) => 1 - 0.15 * w;
/** Friction coefficient: heavier loaded tyres give less grip per newton. */
export const loadMu = (mu, load) => mu * clamp(1 - TYRE.loadSens * (load / TYRE.nominalLoad - 1), 0.65, 1.12);
export const anglePeak = (axle, load) => TYRE.anglePeak[axle] * Math.pow(clamp(load / TYRE.nominalLoad, 0.3, 3), 0.2);

/**
 * Forces in the wheel frame. kappa = slip ratio, alpha = slip angle (positive: sliding to the right).
 * Longitudinal and lateral slip share one friction budget, so braking takes grip from cornering.
 */
export function tyreForce(load, mu, kappa, alpha, peakAngle) {
  const sx = kappa / TYRE.slipPeak, sy = Math.tan(alpha) / Math.tan(peakAngle), s = Math.hypot(sx, sy);
  if (s < 1e-9 || load <= 0) return { fx: 0, fy: 0, usage: 0 };
  const f = mu * load * Math.sin(TYRE.shapeC * Math.atan(B * s));
  return { fx: (f * sx) / s, fy: (-f * sy) / s, usage: s };
}

/** Surface temperature and wear from the sliding power at the contact patch. */
export function heatTyre(w, slidePower, speed, wet, dt) {
  const rolling = 0.03 * w.load * speed; // carcass hysteresis
  const cooling = (0.008 + 0.00025 * speed) * (1 + 1.5 * wet);
  w.temp += ((0.9 * slidePower + 0.6 * rolling) / 7000 - cooling * (w.temp - AMBIENT)) * dt;
  w.temp = clamp(w.temp, AMBIENT, 180);
  w.wear = Math.min(1, w.wear + ((slidePower * dt) / 6e7) * (w.temp > 115 ? 2 : 1) * (1 - 0.6 * wet));
}
