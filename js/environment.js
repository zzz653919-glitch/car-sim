// Time of day and weather, blended smoothly. Pure functions.
import { normalize, lerp } from './math.js';

export const TIMES = {
  night: { sun: normalize([-0.3, 0.7, -0.4]), sunColor: [0.16, 0.2, 0.36], zenith: [0.004, 0.006, 0.025], horizon: [0.085, 0.03, 0.12], ambient: [0.13, 0.11, 0.21], night: 1 },
  sunset: { sun: normalize([-0.8, 0.2, -0.35]), sunColor: [2.3, 0.85, 0.42], zenith: [0.06, 0.04, 0.2], horizon: [0.8, 0.2, 0.22], ambient: [0.3, 0.19, 0.3], night: 0.7 },
  sunrise: { sun: normalize([0.8, 0.24, 0.3]), sunColor: [2.0, 1.4, 0.85], zenith: [0.1, 0.22, 0.45], horizon: [0.85, 0.55, 0.42], ambient: [0.38, 0.36, 0.44], night: 0.35 },
};
export const WEATHERS = {
  clear: { rain: 0, wet: 0.18, fog: 0.0024, dim: 1 },
  rain: { rain: 0.45, wet: 0.8, fog: 0.0036, dim: 0.65 },
  storm: { rain: 1, wet: 1, fog: 0.0052, dim: 0.45 },
  fog: { rain: 0, wet: 0.45, fog: 0.0105, dim: 0.75 },
};
const TIME_ORDER = ['sunset', 'night', 'sunrise'], WEATHER_ORDER = ['clear', 'rain', 'storm', 'rain', 'clear', 'fog'];
export const TIME_PERIOD = 120, WEATHER_PERIOD = 75;

export function createEnvironment() {
  let sky = null, clock = 0;
  return {
    /** settings.time / settings.weather may be 'auto' to cycle. */
    update(settings, dt) {
      clock += dt;
      const time = settings.time === 'auto' ? TIME_ORDER[Math.floor(clock / TIME_PERIOD) % TIME_ORDER.length] : settings.time;
      const weather = settings.weather === 'auto' ? WEATHER_ORDER[Math.floor(clock / WEATHER_PERIOD) % WEATHER_ORDER.length] : settings.weather;
      const t = TIMES[time] ?? TIMES.night, w = WEATHERS[weather] ?? WEATHERS.clear;
      const dim = (c) => c.map((v) => v * w.dim);
      const goal = {
        sun: t.sun, sunColor: dim(t.sunColor), zenith: dim(t.zenith),
        horizon: weather === 'fog' ? t.horizon.map((v) => v * 0.6 + t.ambient[1] * 0.35) : dim(t.horizon),
        ambient: t.ambient, night: t.night, fog: w.fog, wet: w.wet, rain: w.rain,
      };
      if (!sky) sky = goal;
      else {
        const k = 1 - Math.exp(-0.5 * dt);
        for (const key of Object.keys(goal)) sky[key] = Array.isArray(goal[key]) ? goal[key].map((v, i) => lerp(sky[key][i], v, k)) : lerp(sky[key], goal[key], key === 'wet' && goal.wet < sky.wet ? 1 - Math.exp(-0.08 * dt) : k); // roads dry slowly
        sky.sun = normalize(sky.sun);
      }
      return { ...sky, time, weather };
    },
    snap() { sky = null; },
  };
}
