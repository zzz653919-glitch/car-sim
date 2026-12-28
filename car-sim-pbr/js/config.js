export const ROAD = { laneWidth: 3.6, lanes: [-3.6, 0, 3.6], halfWidth: 7.6, chunk: 100 };

/** Road centre line: gentle sweeping curves. s = metres along the road (s = -z). */
export const centerX = (s) => 14 * Math.sin(s / 260) + 7 * Math.sin(s / 113 + 1.7) - 7 * Math.sin(1.7);
export const centerSlope = (s) => (14 / 260) * Math.cos(s / 260) + (7 / 113) * Math.cos(s / 113 + 1.7);
export const roadHeading = (s) => Math.atan(centerSlope(s));
