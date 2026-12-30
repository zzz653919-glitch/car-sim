// Weather states, dynamic changes, lightning and the water drops on the cockpit glass.
import { lerp } from './math.js';

export const WEATHERS = {
  clear: { label: 'Clear', rain: 0, wet: 0.03, fog: 0.0024, dim: 1 }, cloudy: { label: 'Cloudy', rain: 0, wet: 0.03, fog: 0.0032, dim: 0.7 },
  rain: { label: 'Light rain', rain: 0.4, wet: 0.55, fog: 0.0036, dim: 0.65 }, heavy: { label: 'Heavy rain', rain: 0.85, wet: 0.9, fog: 0.0055, dim: 0.5 },
  fog: { label: 'Fog', rain: 0, wet: 0.3, fog: 0.0105, dim: 0.75 }, storm: { label: 'Thunderstorm', rain: 1, wet: 1, fog: 0.0058, dim: 0.4 },
  nightrain: { label: 'Night rain', rain: 0.6, wet: 0.8, fog: 0.0044, dim: 0.55 },
};
const NEXT = { clear: ['cloudy', 'fog'], cloudy: ['clear', 'rain'], rain: ['cloudy', 'heavy', 'nightrain'], heavy: ['rain', 'storm'], storm: ['heavy'], nightrain: ['rain'], fog: ['clear', 'cloudy'] };
const SPEED = { low: 0.08, on: 0.25, high: 0.8 };

export function createWeather(random = Math.random) {
  let now = null, state = 'rain', hold = 40, strike = 8, age = 9, events = [];
  return {
    update(settings, dt) {
      if (settings.weather === 'auto') {
        if ((hold -= dt) <= 0) {
          const options = NEXT[state].filter((s) => s !== 'storm' || settings.thunder !== 'off');
          state = options[Math.floor(random() * options.length)];
          hold = 35 + random() * 40;
        }
      } else state = WEATHERS[settings.weather] ? settings.weather : 'clear';
      const goal = { ...WEATHERS[state] };
      if (settings.rainLevel && settings.rainLevel !== 'auto') { goal.rain = Number(settings.rainLevel); goal.wet = Math.min(1, goal.rain * 1.3); }
      if (settings.fogLevel && settings.fogLevel !== 'auto') goal.fog = Number(settings.fogLevel);
      if (!now) now = goal;
      else for (const key of ['rain', 'wet', 'fog', 'dim']) {
        // the road soaks up water and dries more slowly than the sky changes
        const rate = (SPEED[settings.weatherSpeed] ?? SPEED.on) * (key === 'wet' ? (goal.wet > now.wet ? 0.6 : 0.25) : 1);
        now[key] = lerp(now[key], goal[key], 1 - Math.exp(-rate * dt));
      }
      age += dt;
      if (state === 'storm' && settings.thunder !== 'off' && (strike -= dt) <= 0) {
        strike = 6 + random() * 12;
        age = 0;
        const distance = 200 + random() * 1800;
        events.push({ distance, delay: distance / 343, side: random() * 2 - 1 });
      }
      const flash = age < 0.6 ? Math.exp(-age * 7) * (1 + 0.6 * Math.sin(age * 50)) : 0;
      return { ...now, state, label: WEATHERS[state].label, flash };
    },
    takeStrikes() { const e = events; events = []; return e; },
    snap() { now = null; },
  };
}

/** Drops that gather on the windscreen in the cockpit and are swept away by the wiper. */
export function createGlass() {
  const canvas = document.createElement('canvas'), g = canvas.getContext?.('2d');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;';
  document.getElementById('scene')?.after?.(canvas);
  let wipe = 0;
  return (rain, cockpit, dt) => {
    canvas.hidden = !cockpit;
    if (!cockpit || !g) return;
    const w = (canvas.width ||= 960), h = (canvas.height ||= 540);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = `rgba(0,0,0,${dt * 0.35})`; g.fillRect(0, 0, w, h);
    if ((wipe += dt) > 3.2 - rain * 1.8 && rain > 0.05) { wipe = 0; g.clearRect(0, 0, w, h * 0.7); }
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < rain * dt * 130; i++) {
      const x = Math.random() * w, y = Math.random() * h * 0.62, r = 1 + Math.random() * 2.6;
      g.fillStyle = 'rgba(170,200,255,0.22)'; g.beginPath(); g.ellipse(x, y, r, r * 1.4, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(x - r * 0.3, y - r * 0.6, 1, 1);
    }
  };
}
