// Cockpit data panel. Every number is read from the physics state.
import { aeroBalance } from './physics.js';
import { setup } from './vehicle/modes.js';

const G = 9.81, DEG = 180 / Math.PI;
const TC = ['OFF', 'LOW', 'MID', 'HIGH'], ESC = ['OFF', 'SPORT', 'FULL'];

export function readout(car, cfg) {
  const balance = aeroBalance(car), live = (set, active) => (active ? `${set} ●` : set);
  return [
    ['Mode', cfg.label], ['Speed', `${Math.round(car.v * 3.6)} km/h`], ['RPM', String(Math.round(car.rpm))],
    ['Gear', car.reverse ? 'R' : String(car.gear)], ['Steering', `${(car.steer * DEG).toFixed(1)}°`], ['Turbo', `${car.turboBar.toFixed(2)} bar`],
    ['Engine', `${Math.round(car.temp)} °C`], ['G lat / long', `${(car.sim.ay / G).toFixed(2)} / ${(car.sim.ax / G).toFixed(2)}`],
    ['Downforce', `${(car.downforce.total / 1000).toFixed(1)} kN${balance === null ? '' : ` · ${Math.round(balance * 100)}% F`}`],
    ['TC', live(TC[cfg.tc], car.tcActive)], ['ABS', live(cfg.abs ? 'ON' : 'OFF', car.absActive)], ['ESC', live(ESC[cfg.esc], car.escActive)],
  ];
}

export const wheelRows = (car) => [
  ['Tyre °C', car.wheels.map((w) => [Math.round(w.temp), w.temp > 115 ? 'hot' : w.temp < 55 ? 'cold' : ''])],
  ['Grip μ', car.wheels.map((w) => [w.mu.toFixed(2), w.puddle > 0.3 ? 'cold' : ''])],
  ['Used %', car.wheels.map((w) => [Math.round(Math.min(w.usage, 9.99) * 100), w.locked || w.spinning || w.usage > 1.3 ? 'hot' : ''])],
  ['Load kN', car.wheels.map((w) => [(w.load / 1000).toFixed(1), ''])],
  ['Susp mm', car.wheels.map((w) => [Math.round(w.compression * 1000), ''])],
  ['Brake °C', car.wheels.map((w) => [Math.round(w.brakeTemp), w.brakeTemp > 700 ? 'hot' : ''])],
  ['Wear %', car.wheels.map((w) => [(w.wear * 100).toFixed(1), ''])],
  ['State', car.wheels.map((w) => [w.locked ? 'LOCK' : w.spinning ? 'SPIN' : w.puddle > 0.3 ? 'WATER' : '·', w.locked || w.spinning ? 'hot' : ''])],
];

export const telemetryShown = (settings) => settings.telemetry ?? window.innerWidth >= 900;

export function createTelemetry(root) {
  const list = root.querySelector('dl'), body = root.querySelector('tbody');
  const node = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
  let wait = 0;
  return (car, settings, dt) => {
    const show = telemetryShown(settings);
    root.hidden = !show;
    if (!show || (wait -= dt) > 0) return;
    wait = 0.1;
    const cfg = setup(settings.mode, settings.custom);
    list.replaceChildren(...readout(car, cfg).flatMap(([k, v]) => [node('dt', k), node('dd', v)]));
    body.replaceChildren(...wheelRows(car).map(([name, cells]) => {
      const tr = node('tr');
      tr.append(node('th', name), ...cells.map(([v, c]) => node('td', String(v), c)));
      return tr;
    }));
  };
}
