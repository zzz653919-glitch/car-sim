// Time of day and weather, blended smoothly. Pure functions.
import { normalize, lerp } from './math.js';

export const TIMES = {
  night: { sun: normalize([-0.3, 0.7, -0.4]), sunColor: [0.16, 0.2, 0.36], zenith: [0.004, 0.006, 0.025], horizon: [0.085, 0.03, 0.12], ambient: [0.13, 0.11, 0.21], night: 1 },
  sunset: { sun: normalize([-0.8, 0.2, -0.35]), sunColor: [2.3, 0.85, 0.42], zenith: [0.06, 0.04, 0.2], horizon: [0.8, 0.2, 0.22], ambient: [0.3, 0.19, 0.3], night: 0.7 },
  sunrise: { sun: normalize([0.8, 0.24, 0.3]), sunColor: [2.0, 1.4, 0.85], zenith: [0.1, 0.22, 0.45], horizon: [0.85, 0.55, 0.42], ambient: [0.38, 0.36, 0.44], night: 0.35 },
};
import { createWeather } from './weather.js';
export { WEATHERS } from './weather.js';
const TIME_ORDER = ['sunset', 'night', 'sunrise'];
export const TIME_PERIOD = 120;

export function createEnvironment() {
  let sky = null, clock = 0;
  const weather = createWeather();
  return {
    takeStrikes: () => weather.takeStrikes(),
    update(settings, dt) {
      clock += dt;
      const w = weather.update(settings, dt);
      const time = w.state === 'nightrain' ? 'night' : settings.time === 'auto' ? TIME_ORDER[Math.floor(clock / TIME_PERIOD) % TIME_ORDER.length] : settings.time;
      const t = TIMES[time] ?? TIMES.night, dim = (c) => c.map((v) => v * w.dim);
      const goal = {
        sun: t.sun, sunColor: dim(t.sunColor), zenith: dim(t.zenith),
        horizon: w.state === 'fog' ? t.horizon.map((v) => v * 0.6 + t.ambient[1] * 0.35) : dim(t.horizon),
        ambient: t.ambient, night: t.night,
      };
      if (!sky) sky = goal;
      else {
        const k = 1 - Math.exp(-0.5 * dt);
        for (const key of Object.keys(goal)) sky[key] = Array.isArray(goal[key]) ? goal[key].map((v, i) => lerp(sky[key][i], v, k)) : lerp(sky[key], goal[key], k);
        sky.sun = normalize(sky.sun);
      }
      const lit = (c, gain) => c.map((v) => v + w.flash * gain); // lightning lights the whole city for a moment
      return { ...sky, sunColor: lit(sky.sunColor, 1.6), ambient: lit(sky.ambient, 0.9), horizon: lit(sky.horizon, 0.35), zenith: lit(sky.zenith, 0.2),
        time, weather: w.state, label: w.label, rain: w.rain, wet: w.wet, fog: w.fog, flash: w.flash };
    },
    snap() { sky = null; weather.snap(); },
  };
}
