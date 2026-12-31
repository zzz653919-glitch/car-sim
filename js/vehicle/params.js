// Vehicle constants. SI units everywhere: m, kg, s, N, N·m, rad, °C.
export const SPEC = {
  mass: 1480, unsprung: 40 /* per wheel */, wheelR: 0.36, wheelbase: 2.75, track: 1.8, halfWidth: 1.05, halfLength: 2.3,
  cgHeight: 0.46, cgToFront: 1.5125, cgToRear: 1.2375, // 45 % of the static weight on the front axle
  inertia: { yaw: 2100, pitch: 1900, roll: 560 }, // kg·m², products of inertia are zero by symmetry
  antiHeight: 0.12, rollCentre: 0.1, // geometric (link) load transfer heights
  wheelInertia: 1.3, engineInertia: 0.18,
  finalDrive: 3.3, gears: [3.6, 2.15, 1.48, 1.12, 0.9, 0.74], efficiency: 0.9, idle: 800, redline: 7000,
  spring: [80000, 95000], bump: 5000, rebound: 8000, arb: [25000, 18000], travel: 0.075, bumpStop: 400000,
  brakeTorque: 9500, handbrakeTorque: 3600, rolling: 0.013, maxLock: 0.55,
};
export const G = 9.81, AIR = 1.225, AMBIENT = 22;
