// Driving modes. Every entry is a physical parameter used by the simulation.
import { clamp } from '../math.js';

// tc 0..3 (off..max), abs 0/1, esc 0..2; wing 0..1; split = front share of the AWD torque
export const MODES = {
  road: { label: 'Road', pedalExp: 1.6, pedalRate: 4, steerFreq: 8, steerRate: 2.4, steerGain: 0.9, stiffness: 0.8, damping: 0.85, arb: 0.8, ride: 0.115, wing: 0.25, drs: false, split: 0.42, tc: 3, abs: 1, esc: 2, bias: 0.72, diffLock: 0.3, shift: 0.25 },
  sport: { label: 'Sport', pedalExp: 1.2, pedalRate: 8, steerFreq: 11, steerRate: 3, steerGain: 1, stiffness: 1, damping: 1, arb: 1, ride: 0.1, wing: 0.4, drs: false, split: 0.36, tc: 2, abs: 1, esc: 1, bias: 0.71, diffLock: 0.4, shift: 0.15 },
  track: { label: 'Track', pedalExp: 1, pedalRate: 14, steerFreq: 14, steerRate: 3.8, steerGain: 1.05, stiffness: 1.35, damping: 1.3, arb: 1.3, ride: 0.085, wing: 0.65, drs: true, split: 0.3, tc: 1, abs: 1, esc: 0, bias: 0.7, diffLock: 0.5, shift: 0.08 },
  expert: { label: 'Expert', pedalExp: 1, pedalRate: 20, steerFreq: 15, steerRate: 4.2, steerGain: 1, stiffness: 1.2, damping: 1.2, arb: 1.2, ride: 0.09, wing: 0.5, drs: true, split: 0.3, tc: 0, abs: 1, esc: 0, bias: 0.7, diffLock: 0.5, shift: 0.08 },
};

/** Settings the driver may change: [key, label, [[value, text]], modes that allow it]. */
export const ADJUSTABLE = [
  ['tc', 'Traction control', [[0, 'Off'], [1, 'Low'], [2, 'Mid'], [3, 'High']], ['track', 'expert']],
  ['abs', 'ABS', [[0, 'Off'], [1, 'On']], ['expert']],
  ['esc', 'Stability control', [[0, 'Off'], [1, 'Sport'], [2, 'Full']], ['expert']],
  ['wing', 'Rear wing angle', [[0, 'Low'], [0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [1, 'Max']], ['track', 'expert']],
  ['drs', 'Active drag reduction', [[false, 'Off'], [true, 'On']], ['expert']],
  ['bias', 'Brake balance (front)', [[0.62, '62%'], [0.66, '66%'], [0.7, '70%'], [0.74, '74%'], [0.78, '78%']], ['expert']],
  ['split', 'AWD front torque', [[0, '0% (RWD)'], [0.2, '20%'], [0.3, '30%'], [0.4, '40%'], [0.5, '50%']], ['expert']],
  ['diffLock', 'Differential lock', [[0, 'Open'], [0.25, '25%'], [0.5, '50%'], [0.8, '80%']], ['expert']],
  ['stiffness', 'Spring stiffness', [[0.8, 'Soft'], [1, 'Medium'], [1.2, 'Firm'], [1.5, 'Stiff']], ['expert']],
  ['damping', 'Damping', [[0.8, 'Soft'], [1, 'Medium'], [1.2, 'Firm'], [1.5, 'Stiff']], ['expert']],
  ['arb', 'Anti-roll bars', [[0.5, 'Soft'], [1, 'Medium'], [1.5, 'Stiff']], ['expert']],
  ['ride', 'Ride height', [[0.075, '75 mm'], [0.09, '90 mm'], [0.105, '105 mm'], [0.12, '120 mm']], ['expert']],
  ['steerGain', 'Steering lock', [[0.8, '80%'], [1, '100%'], [1.2, '120%']], ['expert']],
];

/** Parameters in force for a mode, with the driver's own values where that mode allows them. */
export function setup(mode = 'road', custom = {}) {
  const id = MODES[mode] ? mode : 'road', s = { ...MODES[id], id };
  for (const [key, , values, modes] of ADJUSTABLE) {
    const v = custom[id]?.[key];
    if (modes.includes(id) && v !== undefined) s[key] = typeof s[key] === 'number' ? clamp(Number(v), values[0][0], values[values.length - 1][0]) : !!v;
  }
  return s;
}
