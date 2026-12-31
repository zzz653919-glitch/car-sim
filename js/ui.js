import { CATALOG, CARS, fits, install, undo, tuneFor, normalize, bench } from './upgrades.js';
// Menu screens: history, statistics, settings, garage.
import { MODES, ADJUSTABLE, setup } from './vehicle/modes.js';
import { summarize, formatDistance, formatDuration } from './storage.js';

export const PAINTS = [['Crimson', [0.45, 0.008, 0.012]], ['Midnight blue', [0.012, 0.045, 0.22]], ['Pearl white', [0.78, 0.79, 0.8]], ['Graphite', [0.07, 0.08, 0.095]], ['Silver', [0.42, 0.45, 0.48]], ['Racing green', [0.008, 0.11, 0.06]], ['Sunburst', [0.85, 0.38, 0.008]], ['Obsidian black', [0.008, 0.008, 0.011]], ['Gunmetal', [0.09, 0.11, 0.13]], ['Dark titanium', [0.16, 0.14, 0.12]], ['Electric blue', [0.004, 0.13, 0.8]], ['Neon cyan', [0.0, 0.55, 0.62]], ['Deep purple', [0.11, 0.008, 0.26]], ['Metallic red', [0.62, 0.012, 0.02]], ['Chameleon', [0.2, 0.05, 0.35]]];
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const day = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const stat = (label, value) => el('div', { className: 'stat' }, el('span', { textContent: label }), el('b', { textContent: value }));

export function confirmDialog(message, action, label = 'Delete') {
  $('confirm-text').textContent = message;
  $('confirm-yes').textContent = label;
  $('confirm').hidden = false;
  $('confirm-yes').onclick = () => { $('confirm').hidden = true; action(); };
  $('confirm-no').onclick = () => { $('confirm').hidden = true; };
}

export function renderHistory(store, openId = null) {
  const records = store.list(), sum = summarize(records), body = $('history-body');
  $('history-summary').replaceChildren(stat('Total driven', formatDistance(sum.distance)), stat('Best max speed', `${Math.round(sum.maxSpeed)} km/h`), stat('Drives', String(sum.count)));
  $('clear-history').disabled = !records.length;
  if (!records.length) return body.replaceChildren(el('p', { className: 'empty', textContent: 'No drives yet. Drive at least 10 metres and it will appear here.' }));
  body.replaceChildren(...records.map((r) => {
    const open = r.id === openId;
    const head = el('button', { className: 'record-head', ariaExpanded: String(open), onclick: () => renderHistory(store, open ? null : r.id) },
      el('span', {}, el('b', { textContent: day(r.start) }), el('small', { textContent: clock(r.start) })),
      el('span', { textContent: formatDistance(r.distance) }), el('span', { textContent: `${Math.round(r.maxSpeed)} km/h max` }));
    const card = el('article', { className: 'record' }, head);
    if (open) card.append(el('div', { className: 'record-detail' },
      stat('Date', day(r.start)), stat('Started', clock(r.start)), stat('Ended', clock(r.end)), stat('Distance', formatDistance(r.distance)),
      stat('Max speed', `${r.maxSpeed.toFixed(1)} km/h`), stat('Average speed', `${r.avgSpeed.toFixed(1)} km/h`), stat('Driving time', formatDuration(r.duration)),
      el('button', { className: 'danger delete-record', textContent: 'Delete record', onclick: () => confirmDialog('Delete this driving record?', () => { store.remove(r.id); renderHistory(store); }) })));
    return card;
  }));
}

export function renderStats(store) {
  const records = store.list(), s = summarize(records);
  $('stats-body').replaceChildren(stat('Total distance', formatDistance(s.distance)), stat('Total driving time', formatDuration(s.duration)), stat('Drives', String(s.count)),
    stat('Best max speed', `${Math.round(s.maxSpeed)} km/h`), stat('Overall average', `${Math.round(s.avgSpeed)} km/h`), stat('Longest drive', formatDistance(s.longest)));
  const recent = records.slice(0, 12).reverse(), max = Math.max(1, ...recent.map((r) => r.distance));
  $('stats-chart').replaceChildren(...recent.map((r) => el('div', { className: 'bar', title: `${day(r.start)} ${clock(r.start)}` },
    el('small', { textContent: formatDistance(r.distance) }), el('i', { style: `height:${Math.max(2, (r.distance / max) * 120)}px` }))));
  $('stats-chart-title').hidden = !recent.length;
}

const OPTIONS = [
  ['mode', 'Driving mode (V)', Object.entries(MODES).map(([id, m]) => [id, m.label])],
  ['manual', 'Transmission (G)', [[false, 'Automatic'], [true, 'Manual (Q/E)']]],
  ['telemetry', 'Telemetry panel (H)', [[true, 'On'], [false, 'Off']]],
  ['time', 'Time of day', [['night', 'Night'], ['sunset', 'Sunset'], ['sunrise', 'Sunrise'], ['auto', 'Cycle']]],
  ['weather', 'Weather', [['auto', 'Dynamic'], ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['rain', 'Light rain'], ['heavy', 'Heavy rain'], ['nightrain', 'Night rain'], ['fog', 'Fog'], ['storm', 'Thunderstorm']]],
  ['rainLevel', 'Rain intensity', [['auto', 'Auto'], ['0.25', 'Low'], ['0.6', 'Medium'], ['1', 'High']]],
  ['fogLevel', 'Fog density', [['auto', 'Auto'], ['0.0015', 'Thin'], ['0.005', 'Medium'], ['0.009', 'Dense']]],
  ['weatherSpeed', 'Weather transition', [['low', 'Slow'], ['on', 'Normal'], ['high', 'Fast']]],
  ['thunder', 'Thunder and lightning', [['on', 'On'], ['off', 'Off']]],
  ['weatherReset', 'Weather settings', [['go', 'Reset']]],
  ['traffic', 'Traffic', [['off', 'None'], ['light', 'Low'], ['medium', 'Medium'], ['heavy', 'High']]],
  ['bloom', 'Bloom strength', [['off', 'Off'], ['low', 'Low'], ['on', 'Normal'], ['strong', 'Strong']]],
  ['bloomThreshold', 'Bloom threshold', [['low', 'Low'], ['on', 'Normal'], ['high', 'High']]],
  ['bloomRadius', 'Bloom radius', [['low', 'Tight'], ['on', 'Normal'], ['high', 'Wide']]],
  ['volumetric', 'Volumetric light', [['on', 'On'], ['off', 'Off']]],
  ['reflections', 'Reflections', [['on', 'On'], ['off', 'Off']]],
  ['motionBlur', 'Motion blur', [['on', 'On'], ['off', 'Off']]],
  ['shadows', 'Shadows (daytime)', [['off', 'Off'], ['low', 'Low'], ['auto', 'Auto'], ['high', 'High']]],
  ['textures', 'Texture quality', [['low', 'Low'], ['auto', 'Auto'], ['high', 'High']]],
  ['antialias', 'Anti-aliasing', [['off', 'Off'], ['auto', 'Auto'], ['4', '4x']]],
  ['quality', 'Graphics quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]],
  ['headlights', 'Headlights (L)', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']]],
  ['sound', 'Sound', [[true, 'On'], [false, 'Off']]],
  ['sensitivity', 'Steering sensitivity', [['low', 'Low'], ['on', 'Normal'], ['high', 'High']]],
];

export function renderSettings(settings, change) {
  const seed = el('input', { id: 'seed-input', value: settings.seed, maxLength: 24, ariaLabel: 'City seed' });
  const apply = (value) => { change('seed', value.trim() || 'neon'); renderSettings(settings, change); };
  const seedRow = el('form', { className: 'setting', onsubmit: (e) => { e.preventDefault(); apply(seed.value); } },
    el('span', { textContent: 'City seed (same seed, same city)' }),
    el('div', { className: 'segmented' }, seed, el('button', { type: 'submit', textContent: 'Build' }),
      el('button', { type: 'button', textContent: 'Random', onclick: () => apply(Math.random().toString(36).slice(2, 8)) })));
  const now = setup(settings.mode, settings.custom);
  const tuning = ADJUSTABLE.filter(([, , , modes]) => modes.includes(now.id)).map(([key, label, values]) => el('div', { className: 'setting' },
    el('span', { textContent: `${MODES[now.id].label} setup · ${label}` }),
    el('div', { className: 'segmented' }, ...values.map(([value, text]) => el('button', {
      textContent: text, className: now[key] == value ? 'active' : '', // eslint-disable-line eqeqeq
      onclick: () => { change('custom', { ...settings.custom, [now.id]: { ...settings.custom[now.id], [key]: value } }); renderSettings(settings, change); },
    })))));
  const rows = OPTIONS.map(([key, label, values]) => el('div', { className: 'setting' },
    el('span', { textContent: label }),
    el('div', { className: 'segmented' }, ...values.map(([value, text]) => el('button', {
      textContent: text, className: (key === 'telemetry' ? settings[key] ?? window.innerWidth >= 900 : settings[key]) === value ? 'active' : '',
      onclick: () => { change(key, value); renderSettings(settings, change); },
    })))));
  $('settings-body').replaceChildren(seedRow, rows[0], ...tuning, ...rows.slice(1));
}

function renderUpgrades(settings, change) {
  const g = settings.garage;
  let box = $('upgrades');
  if (!box) { box = el('div', { id: 'upgrades' }); $('swatches').parentElement.append(box); }
  const now = bench(tuneFor(g)), stock = bench(tuneFor(normalize())), t = tuneFor(g);
  const save = () => { change('garage', g); renderUpgrades(settings, change); };
  box.replaceChildren(
    el('div', { className: 'setting' }, el('span', { textContent: 'Car' }), el('div', { className: 'segmented' },
      ...Object.entries(CARS).map(([id, name]) => el('button', { textContent: name, className: g.car === id ? 'active' : '', onclick: () => { g.car = id; save(); } })))),
    el('div', { className: 'setting' }, el('span', { textContent: 'View · drag to turn' }), el('div', { className: 'segmented' },
      ...['Spin', 'Full', 'Wheel', 'Lights'].map((name) => el('button', { textContent: name, onclick: () => change('view', name) })))),
    el('button', { textContent: 'Previous setup', disabled: !g.previous, onclick: () => { undo(g); save(); } }),
    el('p', { textContent: `0–100: ${now.sprint.toFixed(1)} s (stock ${stock.sprint.toFixed(1)}) · 100–0: ${now.braking.toFixed(0)} m (stock ${stock.braking.toFixed(0)}) · ${t.vmax} km/h · energy ${t.magnetic ? t.capacity : 0}` }),
    ...Object.entries(CATALOG).filter(([k]) => fits(g.car, k)).map(([k, list]) => el('div', { className: 'setting' }, el('span', { textContent: k[0].toUpperCase() + k.slice(1) }),
      el('div', { className: 'segmented' }, ...list.map(([name], i) => el('button', { textContent: name, className: g.build[k] === i ? 'active' : '',
        onclick: () => { if (install(g, k, i)) save(); } }))))),
    el('div', { className: 'setting' }, el('span', { textContent: `Ride height ${g.ride * 1.5} cm` }), el('div', { className: 'segmented' },
      ...[-1, 1].map((d) => el('button', { textContent: d < 0 ? 'Lower' : 'Raise', onclick: () => { g.ride = Math.min(3, Math.max(-3, g.ride + d)); save(); } })))),
  );
}

export function renderGarage(settings, change) {
  renderUpgrades(settings, change);
  $('paint-name').textContent = PAINTS[settings.paint]?.[0] ?? '';
  $('swatches').replaceChildren(...PAINTS.map(([name, rgb], i) => el('button', {
    ariaLabel: name, title: name, className: i === settings.paint ? 'active' : '',
    style: `background:rgb(${rgb.map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',')})`,
    onclick: () => { change('paint', i); renderGarage(settings, change); },
  })));
}
