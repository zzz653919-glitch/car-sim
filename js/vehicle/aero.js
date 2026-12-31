// Downforce and drag with ride-height dependent ground effect and active elements.
import { clamp } from '../math.js';
import { AIR } from './params.js';

/** ride* = current ground clearance in metres under each axle. Returns newtons. */
export function aeroForces(speed, wing, airbrake, rideFront, rideRear) {
  const q = 0.5 * AIR * speed * speed;
  // the floor gains as it nears the road, then stalls when almost touching
  const floor = (h) => 1 + 0.35 * clamp((0.11 - h) / 0.06, 0, 1) - 0.8 * clamp((0.045 - h) / 0.03, 0, 1);
  const front = q * (0.55 + 0.4 * floor(rideFront));
  const rear = q * (0.4 + 0.65 * wing + 0.5 * floor(rideRear) + 0.35 * airbrake);
  const drag = q * (0.7 + 0.22 * wing + 0.55 * airbrake);
  return { front, rear, drag };
}
