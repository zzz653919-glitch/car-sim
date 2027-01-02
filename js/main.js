import { Renderer } from './renderer.js';
import { createCity, B, laneCenter } from './city.js';
import { buildChunk, unitMeshes } from './cityMesh.js';
import { vehicleModel, wheelMesh, cockpitMesh, steeringWheelMesh } from './models.js';
import { TYPES, carMesh, alloyWheel, pickLod } from './fleet.js';
import { activeWing, frontFlaps } from './hypercar.js';
import * as U from './upgrades.js';
import { createCar, stepCar, ackermann, toggleMagnetic, shiftGear } from './physics.js';
import { MODES, ADJUSTABLE, setup } from './vehicle/modes.js';
import { createTelemetry, telemetryShown } from './telemetry.js';
import { createTraffic, stepTraffic, resolveContact } from './traffic.js';
import { createImpact } from './impact.js';
import { createGlass } from './weather.js';
import { DRONES, droneMesh, rotorMesh, createDrones, stepDrones, droneItems } from './drones.js';
import { createEnvironment, WEATHERS } from './environment.js';
import { createStore, summarize, makeRecord, formatDistance, formatDuration, MIN_DISTANCE } from './storage.js';
import { Dashboard } from './dashboard.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { adAtlas } from './ads.js';
import { Mesh, K } from './geometry.js';
import { $, PAINTS, renderHistory, renderStats, renderSettings, renderGarage, confirmDialog } from './ui.js';
import { chain, translate, scale, rotX, rotY, rotZ, perspective, lookAt, mul, damp, clamp } from './math.js';

const DENSITY = { off: 0, light: 9, medium: 16, heavy: 24 };
const DISTRICT_TRAFFIC = { downtown: 1.15, commercial: 1.25, residential: 0.7, industrial: 0.85 };
const CAMERAS = ['Third person', 'Cockpit'];
const RADIUS = { low: 2, medium: 3, high: 4, ultra: 4 };
const MIRROR_RANGE = { medium: 220, high: 300, ultra: 360 };
const STEP = 1 / 120;
const START = [1.75, 40];

let backend;
try { backend = window.localStorage; } catch { backend = { getItem: () => null, setItem: () => { throw new Error(); }, removeItem() {} }; }
const store = createStore(backend);
store.recoverDraft();
const settings = store.settings();
if (settings.camera >= CAMERAS.length) settings.camera = 0;

let renderer;
try { renderer = new Renderer($('scene'), adAtlas()); } catch (error) { $('fatal').hidden = false; $('fatal').textContent = `Cannot start 3D graphics: ${error.message}`; throw error; }
renderer.setQuality(settings.quality);
renderer.setOptions(settings);
settings.garage = U.normalize(settings.garage);
let tune = U.tuneFor(settings.garage), parts, zoom = 1;
const wing = renderer.upload(activeWing()), flaps = renderer.upload(frontFlaps());
const gear = (mesh) => mesh && mesh.count && renderer.upload(mesh), built = new Map();
const once = (key, make) => built.get(key) ?? built.set(key, make()).get(key); // geometry cache
function fit() {
  const b = settings.garage.build;
  tune = U.tuneFor(settings.garage);
  const radius = TYPES[settings.garage.car]?.wheelR ?? 0.36, own = settings.garage.car === 'player';
  parts = {
    ...once(`w${b.wheels}-${radius}`, () => { const w = U.wheelParts(b.wheels, radius); return { wheel: gear(w.wheel), halo: gear(w.halo) }; }),
    spoiler: own && once(`s${b.spoiler}`, () => gear(U.spoilerMesh(b.spoiler))),
    glow: own && once(`u${b.underglow}`, () => gear(U.underglowMesh(b.underglow))),
    coils: own && tune.magSusp ? once('coils', () => gear(U.coilMesh())) : null,
  };
}
window.addEventListener('wheel', (e) => { if (screen === 'garage') zoom = Math.min(1.5, Math.max(0.45, zoom + Math.sign(e.deltaY) * 0.08)); }, { passive: true });
function boost() {
  car.boost = !car.boost && (car.energy ?? tune.capacity) > 5;
}
function magnetic() {
  const why = toggleMagnetic(car, tune);
  if (why) { $('toast').textContent = why; $('toast').hidden = false; toastTimer = 3; }
}

// Geometry is built once per type and level of detail, then shared by every car of that type.
const cached = (m, wheel) => ({ ...m, geo: renderer.upload(m.mesh), wheel: wheel && renderer.upload(wheel) });
const models = Object.fromEntries(['player', 'truck', 'bus'].map((kind) => {
  const m = vehicleModel(kind);
  return [kind, [cached(m, wheelMesh(m.wheelR, kind === 'player' ? 0.29 : 0.34))]];
}));
for (const [kind, T] of Object.entries(TYPES)) {
  models[kind] = [0, 1, 2, 3].map((lod) => {
    const mesh = carMesh(T, lod), x = T.width / 2 - 0.13, wheels = T.axle.flatMap((z, i) => [[-x, z, 1 - i], [x, z, 1 - i]]);
    if (lod === 3) for (const [wx, wz] of wheels) mesh.box(wx, T.wheelR, wz, 0.24, T.wheelR * 1.8, T.wheelR * 1.8, { c: [0.02, 0.02, 0.02], r: 0.9 });
    return cached({ mesh, wheelR: T.wheelR, wheels: lod === 3 ? [] : wheels }, lod < 3 && alloyWheel(T.wheelR, T.rim, lod));
  });
}

const interior = renderer.upload(cockpitMesh()), steeringWheel = renderer.upload(steeringWheelMesh());
const lampMesh = (color) => { const m = new Mesh(); m.box(0, 0.5, 0, 1, 1, 1, { c: color, r: 0.4, k: K.NEON }); return renderer.upload(m); };
const units = Object.fromEntries(Object.entries(unitMeshes()).map(([k, m]) => [k, renderer.upload(m)]));

const dashboard = new Dashboard($('cluster'));
const telemetry = createTelemetry($('telemetry'));
const audio = createAudio(), glass = createGlass();
const droneModels = Object.fromEntries(Object.entries(DRONES).map(([k, d]) => [k, { body: renderer.upload(droneMesh(k)), rotor: renderer.upload(rotorMesh(d.rotor)) }]));
let drones = createDrones(18, 40), spray = null;
const bolt = (() => { const m = new Mesh(), r = [0, 3, -2, 4, 1, -3, 0, 2]; r.forEach((x, i) => m.box(x + (r[i + 1] ?? x) / 4, 95 - i * 9, 0, 0.7, 10, 0.7, { c: [0.85, 0.9, 1], r: 0.2, k: K.NEON })); return renderer.upload(m); })();
let boltSide = 0;

/** Water thrown up behind the wheels of every nearby car on a wet road. */
const impact = createImpact();
let impactBatches = [];
const flashEl = document.createElement('div');
flashEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center, transparent 35%, rgba(255,60,30,.85));';
document.body?.append(flashEl);

function waterSpray(cars, origin) {
  const data = [];
  if (sky.wet > 0.35) for (const c of cars) {
    if (c.speed < 8) continue;
    for (let i = 0; i < 18; i++) {
      const age = (clock * 2.2 + i * 0.137) % 1, side = i % 2 ? 0.85 : -0.85, size = 0.12 + age * 0.45;
      data.push(size, 0, 0, 0, size * 0.6, 0, 0, 0, size * 0.1, c.x + side * (1 + age * 0.5) - origin[0] + Math.sin(i * 7.3) * age * 0.4,
        0.1 + Math.sin(age * 3.1) * (0.2 + (i % 5) * 0.09) * Math.min(1, c.speed / 40), c.z + 1.6 + age * Math.min(9, c.speed * 0.14) - origin[1],
        0.09, 0.11, 0.16, 0, 0, 0, K.SMOKE, i / 40);
    }
  }
  return data.length ? renderer.batch(units.box, new Float32Array(data)) : null;
}
const environment = createEnvironment();
const chunks = new Map(), queue = [];
let city = createCity(settings.seed), car, traffic, sky;
let screen = 'menu', session = null, accumulator = 0, last = performance.now(), clock = 0, orbit = 2.2, camHeading = 0;
let lightsOverride = null, toastTimer = 0, draftTimer = 0, hitCooldown = 0, best = null, frames = 0, fpsTime = 0, fps = 60;

const plan = () => city.unwarp(car.x, car.z);
function playerState() {
  const [u, v] = plan(), j = city.jacobian(u, v), e = Math.sin(car.heading), n = Math.cos(car.heading);
  const du = e - j.xv * n, dv = n - j.vu * e, l = Math.hypot(du, dv);
  return { u, v, y: car.y, du: du / l, dv: dv / l, speed: car.sim.vx };
}
const trafficCount = () => { const [u, v] = plan(); return Math.round(DENSITY[settings.traffic] * DISTRICT_TRAFFIC[city.district(Math.floor(u / B), Math.floor(v / B))]); };

const view = { blend: null, gx: 0, gy: 0 };
function placeCar() {
  car = createCar();
  [car.x, car.z] = city.warp(...START);
  car.heading = city.headingOf(0, 1);
  camHeading = car.heading;
  view.blend = null;
}
function resetWorld(seed = Math.floor(Math.random() * 1e6)) {
  placeCar();
  traffic = createTraffic(city, DENSITY[settings.traffic], seed);
  accumulator = 0;
}
function rebuildCity() {
  for (const chunk of chunks.values()) disposeChunk(chunk);
  chunks.clear();
  queue.length = 0;
  city = createCity(settings.seed);
  resetWorld(city.S >>> 0);
  stream(true);
}

function show(name) {
  screen = name;
  for (const node of document.querySelectorAll('[data-screen]')) node.hidden = node.dataset.screen !== name;
  $('hud').hidden = !(name === 'drive' || name === 'pause');
  $('confirm').hidden = true;
  input.clear();
  if (name === 'history') renderHistory(store);
  if (name === 'stats') renderStats(store);
  if (name === 'settings') renderSettings(settings, change);
  if (name === 'garage') renderGarage(settings, change);
  if (name === 'menu') $('seed-label').textContent = `City seed: ${settings.seed}`;
  if (name === 'pause') $('pause-info').textContent = `${formatDistance(car.distance)} · ${formatDuration(car.time)}${car.distance < MIN_DISTANCE ? ' · too short to save yet' : ''}`;
}

$('mag-button').onclick = magnetic;
fit();
let spin = true, dragX = null;
window.addEventListener('pointerdown', (e) => { if (screen === 'garage' && !e.target.closest('button, #upgrades, .garage-panel')) { dragX = e.clientX; spin = false; } });
window.addEventListener('pointermove', (e) => { if (dragX !== null) { orbit -= (e.clientX - dragX) * 0.008; dragX = e.clientX; } });
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { dragX = null; });
function change(key, value) {
  if (key === 'view') { // garage camera presets
    spin = value === 'Spin';
    zoom = { Wheel: 0.5, Lights: 0.55 }[value] ?? 1;
    if (!spin) orbit = { Wheel: 1.75, Lights: 2.75 }[value] ?? 2.3;
    return;
  }
  if (key === 'weatherReset') {
    Object.assign(settings, { weather: 'rain', rainLevel: 'auto', fogLevel: 'auto', weatherSpeed: 'on', thunder: 'on' });
    store.saveSettings(settings); environment.snap(); return;
  }
  settings[key] = value;
  store.saveSettings(settings);
  if (key === 'quality') { renderer.setQuality(value); stream(true); }
  if (['reflections', 'shadows', 'textures', 'antialias'].includes(key)) renderer.setOptions(settings);
  if (key === 'garage') fit();
  if (key === 'traffic') traffic = createTraffic(city, DENSITY[value], 5, playerState());
  if (key === 'headlights') lightsOverride = null;
  if (['mode', 'manual'].includes(key)) syncControls();
  if (key === 'time' || key === 'weather') environment.snap();
  if (key === 'seed') rebuildCity();
}

const record = () => makeRecord({ start: session.start, end: Date.now(), distance: car.distance, maxSpeed: car.maxSpeed, duration: car.time });
function saveDraft() {
  if (session && car.distance >= MIN_DISTANCE) store.saveDraft({ ...record(), id: session.id });
}
function startDrive() {
  resetWorld();
  stream(true);
  const start = Date.now();
  impact.reset();
  best = summarize(store.list());
  session = { start, id: makeRecord({ start, end: start, distance: 0, maxSpeed: 0, duration: 0 }).id };
  show('drive');
}
function endDrive() {
  if (session && car.distance >= MIN_DISTANCE) store.add({ ...record(), id: session.id });
  store.clearDraft();
  session = null;
  resetWorld();
  show('menu');
}
function pause() { if (screen === 'drive') { saveDraft(); show('pause'); } else if (screen === 'pause') show('drive'); }
function nextCamera() {
  change('camera', (settings.camera + 1) % CAMERAS.length);
  toast(`${CAMERAS[settings.camera]} camera`);
}
function toggleReverse() {
  if (screen !== 'drive') return;
  if (car.v > 0.5) return toast('Stop before changing direction');
  car.reverse = !car.reverse;
  toast(car.reverse ? 'Reverse' : 'Drive');
}
function syncControls() {
  $('mode-button').textContent = MODES[setup(settings.mode).id].label;
  $('shift-up-button').hidden = $('shift-down-button').hidden = !settings.manual;
}
function nextMode() {
  const ids = Object.keys(MODES);
  change('mode', ids[(ids.indexOf(settings.mode) + 1) % ids.length]);
  toast(`${MODES[settings.mode].label} mode`);
}
/** Cycle an assistance setting, where the current mode lets the driver choose it. */
function cycleAid(key) {
  const now = setup(settings.mode, settings.custom), [, label, values, modes] = ADJUSTABLE.find(([k]) => k === key);
  if (!modes.includes(now.id)) return toast(`${label}: fixed in ${MODES[now.id].label} mode`);
  const [value, text] = values[(values.findIndex(([v]) => v === now[key]) + 1) % values.length];
  change('custom', { ...settings.custom, [now.id]: { ...settings.custom[now.id], [key]: value } });
  toast(`${label}: ${text}`);
}
function toggleGearbox() { change('manual', !settings.manual); toast(settings.manual ? 'Manual gearbox · Q / E' : 'Automatic gearbox'); }
function shift(direction) {
  if (screen !== 'drive' || !settings.manual) return;
  const why = shiftGear(car, direction).trim();
  if (why) toast(why);
}
function toggleTelemetry() { change('telemetry', !telemetryShown(settings)); }
const lightsOn = () => lightsOverride ?? (settings.headlights === 'on' || (settings.headlights === 'auto' && (sky.night > 0.3 || sky.rain > 0.2 || car.y < -1)));
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; toastTimer = 1.6; }

const input = createInput({
  magnetic,
  boost,
  driving: () => screen === 'drive' || screen === 'pause',
  camera: nextCamera,
  lights: () => { lightsOverride = !lightsOn(); toast(`Headlights ${lightsOverride ? 'on' : 'off'}`); },
  reverse: toggleReverse,
  pause,
  mode: nextMode,
  aid: cycleAid,
  gearbox: toggleGearbox,
  shift,
  telemetry: toggleTelemetry,
  back: () => { if (screen !== 'menu') show('menu'); },
});

$('start').onclick = startDrive;
$('pause-button').onclick = pause;
$('camera-button').onclick = nextCamera;
$('reverse-button').onclick = toggleReverse;
$('mode-button').onclick = nextMode;
$('data-button').onclick = toggleTelemetry;
$('shift-up-button').onclick = () => shift(1);
$('shift-down-button').onclick = () => shift(-1);
syncControls();
$('resume').onclick = () => show('drive');
$('end-drive').onclick = endDrive;
$('clear-history').onclick = () => confirmDialog('Clear all driving history? This cannot be undone.', () => { store.clear(); renderHistory(store); }, 'Clear history');
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => show(b.dataset.go);
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'drive') pause(); });
window.addEventListener('pagehide', saveDraft);

function update(dt) {
  const controls = input.read();
  Object.assign(controls, {
    mode: settings.mode, custom: settings.custom, manual: settings.manual, wet: sky.wet, rain: sky.rain, tune,
    sensitivity: { low: 0.8, high: 1.2 }[settings.sensitivity] ?? 1,
  });
  car.manual = settings.manual;
  stepCar(car, controls, dt, settings.laneAssist, city);
  const me = playerState();
  stepTraffic(traffic, me, dt);
  hitCooldown -= dt;
  const before = [me.u, me.v];
  const contact = resolveContact(traffic, me);
  const velocity = [Math.sin(car.heading) * car.v, -Math.cos(car.heading) * car.v];
  if (car.scraping && car.v > 5) { const side = Math.sign(car.x) || 1; impact.scrape([car.x + side * 1.05, 0.5, car.z], velocity); }
  if (contact) {
    const other = contact.car, closing = Math.abs(car.v - other.speed / (contact.side ? 1 : 0.6));
    const at = [(car.x + other.u) / 2, 0.65, (car.z - other.v) / 2];
    if (clock - (other.hitAt ?? -9) > 0.6) {
      other.hitAt = clock;
      const strength = impact.burst(at, velocity, closing + (contact.side ? 3 : 0));
      other.rollV = (other.rollV ?? 0) + (Math.sign(other.u - me.u) || 1) * strength * 0.8; // the struck car rocks
      other.pitchV = (other.pitchV ?? 0) + strength * 0.5;
      if (settings.sound) audio.crash(strength);
      if (closing > 2.5) toast(`Collision · ${Math.round(closing * 3.6)} km/h · damage ${impact.damage}%`);
    } else if (contact.side && car.v > 8) impact.scrape(at, velocity);
    const road = city.constrain(me.u, me.v, car.y, 1.05);
    [car.x, car.z] = city.warp(road.u, road.v);
    car.v *= contact.side ? 0.998 : Math.hypot(me.u - before[0], me.v - before[1]) > 0.1 ? 0.8 : 0.97; // a side brush barely slows you
  }
  return controls;
}

// ---------- chunk streaming ----------
function disposeChunk(c) {
  renderer.free(c.road);
  for (const b of c.batches) renderer.release(b.batch);
}
function loadChunk(i, j) {
  const data = buildChunk(city, i, j);
  const parts = [['major', units.box, {}], ['minor', units.box, {}], ['facade', units.box, {}], ['poles', units.pole, {}], ['signs', units.quad, {}], ['holo', units.quad, { transparent: true }]];
  const batches = parts.filter(([name]) => data[name].length).map(([name, geo, opts]) => ({ name, batch: renderer.batch(geo, data[name]), ...opts }));
  const top = batches.length ? 260 : 10;
  const lights = [], d = data.signs;
  for (let o = 0; o < d.length; o += 20) lights.push({ p: [d[o + 9], d[o + 10] + d[o + 4] / 2, d[o + 11]], color: [d[o + 15], d[o + 16], d[o + 17]] });
  chunks.set(data.key, { lights, i, j, origin: data.origin, road: renderer.upload(data.road), batches, top });
}
/** Keep the chunks around the player loaded. One new chunk per frame unless `all`. */
function stream(all = false) {
  const cj = Math.floor(plan()[1] / B), R = RADIUS[settings.quality] ?? 3;
  for (const [key, c] of chunks) if (c.j < cj - 2 || c.j > cj + R + 1) { disposeChunk(c); chunks.delete(key); }
  queue.length = 0;
  for (let j = cj - 1; j <= cj + R + 1; j++) for (const i of [-1, 0]) if (!chunks.has(`${i},${j}`)) queue.push([i, j]);
  for (const [i, j] of all ? queue : queue.slice(0, 1)) loadChunk(i, j);
}

/** Frustum test for a chunk's bounding box, relative to the render origin. */
function visible(vp, x0, y0, z0, x1, y1, z1) {
  for (let plane = 0; plane < 5; plane++) {
    const axis = plane >> 1, sign = plane & 1 ? -1 : 1;
    const a = vp[3] + sign * vp[axis], b = vp[7] + sign * vp[4 + axis], c = vp[11] + sign * vp[8 + axis], d = vp[15] + sign * vp[12 + axis];
    if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + d < 0) return false;
  }
  return true;
}

function scene(cam, origin) {
  const eye = cam.eye;
  const items = [], batches = [], paint = PAINTS[settings.paint]?.[1] ?? PAINTS[0][1];
  const I = translate(0, 0, 0);
  for (const c of chunks.values()) {
    const x = c.origin[0] - origin[0], z = c.origin[1] - origin[1], offset = [x, 0, z];
    const box = [x - 40, -12, z - B - 40, x + B + 40, c.top, z + 40];
    const seen = visible(cam.viewProj, ...box), mirrored = visible(cam.mirrorViewProj, ...box);
    const dist = Math.hypot(x + B / 2 - cam.eye[0], z - B / 2 - cam.eye[2]);
    if (!seen && !mirrored && dist > 200) continue;
    if (seen || mirrored) {
      const model = chain(translate(x, 0, z), I);
      items.push({ geo: c.road, model, noShadow: true, noMirror: true });
    }
    for (const b of c.batches) {
      // level of detail: small objects and poles disappear with distance
      if ((b.name === 'facade' && dist > (settings.quality === 'low' ? 90 : 210)) || (b.name === 'minor' && dist > 380) || (b.name === 'poles' && dist > 300)) continue;
      if (!seen && !mirrored && b.name !== 'major') continue;
      batches.push({ batch: b.batch, offset, transparent: b.transparent, shadow: (b.name === 'major' || b.name === 'poles') && dist < 250, mirror: mirrored && dist < (MIRROR_RANGE[settings.quality] ?? 250) });
    }
  }

  const add = (kind, x, y, z, heading, pitch, color, state, cockpit = false, lod = 1) => {
    const picked = kind === 'player' ? settings.garage.car : kind, m = picked === kind ? models[kind][lod] ?? models[kind][0] : models[picked][0], base = chain(translate(x - origin[0], y, z - origin[1]), rotY(-heading), rotX(pitch));
    const body = chain(base, translate(0, state.heave + 0.5, 0), rotZ(state.roll), rotX(state.pitch), translate(0, -0.5, 0));
    if (cockpit) {
      items.push({ geo: interior, model: body, paint, noShadow: true, noMirror: true });
      items.push({ geo: steeringWheel, model: chain(body, translate(-0.36, 0.95, -0.34), rotX(-0.35), rotZ(-(car.wheel ?? 0) * 2.3)), noShadow: true, noMirror: true });
      return;
    }
    items.push({ geo: m.geo, model: body, paint: color, energy: state.energy, head: state.head, tail: state.tail, signalL: state.signalL, signalR: state.signalR, reverse: state.reverse, noShadow: lod === 3 });
    const turn = ackermann(state.steer);
    const mine = kind === 'player', energy = state.energy;
    if (mine) for (const geo of [parts.spoiler, parts.glow, parts.coils]) if (geo) items.push({ geo, model: body, energy: geo === parts.coils ? energy - 0.5 : 1, noShadow: geo !== parts.spoiler });
    if (mine && settings.garage.car === 'player') { // wing rises with speed and stands up under braking
      const aero = car.aero ?? 0, air = car.airbrake ?? 0;
      if (settings.garage.build.spoiler === 0) items.push({ geo: wing, model: chain(body, translate(0, 0.93 + aero * 0.17 + air * 0.08, 2.02), rotX(-0.06 - aero * 0.08 - air * 0.75)), tail: state.tail });
      items.push({ geo: flaps, model: chain(body, translate(0, 0.19 - aero * 0.03, -2.34), rotX(aero * 0.25 + air * 0.5)) });
    }
    for (const [wx, wz, front] of m.wheels) {
      if (mine && parts.halo) items.push({ geo: parts.halo, energy, noShadow: true, model: chain(base, translate(wx, m.wheelR, wz), rotY((front ? -turn[wx < 0 ? 0 : 1] : 0) + (wx < 0 ? Math.PI : 0)), rotX(clock * (2 + car.v * 0.5))) });
      items.push({ geo: mine ? parts.wheel : m.wheel, model: chain(base, translate(wx, m.wheelR, wz), rotY((front ? -turn[wx < 0 ? 0 : 1] : 0) + (wx < 0 ? Math.PI : 0)), rotX((wx < 0 ? 1 : -1) * (state.spins?.[(front ? 0 : 2) + (wx < 0 ? 0 : 1)] ?? state.spin))) });
    }
  };

  const driving = screen === 'drive' || screen === 'pause', on = lightsOn();
  const blink = clock * 1.6 % 1 < 0.55 ? 1 : 0;
  add('player', car.x, car.y, car.z, car.heading, Math.atan(car.slope), paint, {
    heave: car.heave + car.lift || car.heave, energy: car.mag ? 2 + (car.accel > 0 ? car.accel * 0.25 : 0) + (car.regen > 1 ? 1.5 : 0) : 0.5, roll: car.roll, pitch: car.pitch, steer: car.steer, spin: car.wheelAngle, spins: car.wheels.map((w) => w.angle),
    signalL: car.indicator < 0 ? blink : 0, signalR: car.indicator > 0 ? blink : 0, reverse: car.reverse ? 1 : 0,
    head: on ? 3 : 0.12, tail: car.braking && screen === 'drive' ? 2.4 : car.reverse ? 1.2 : on ? 0.6 : 0.08,
  }, driving && view.blend > 0.85);

  for (const t of traffic.cars) {
    const [x, z] = city.warp(t.u, t.v), shift = laneCenter(t.next ?? t.lane) - t.u, on = t.next !== undefined || Math.abs(shift) > 0.9 ? blink : 0;
    t.lod = pickLod(t.lod, Math.hypot(x - origin[0] - eye[0], z - origin[1] - eye[2]));
    if (Math.hypot(x - car.x, z - car.z) > 330) continue;
    add(t.kind, x, 0, z, city.headingOf(t.du, t.dv), 0, t.color, {
      heave: t.lod < 3 ? t.heave ?? 0 : 0, roll: t.lod < 3 ? t.roll ?? 0 : 0, pitch: t.pitch ?? 0, steer: t.steer ?? 0,
      signalL: shift < 0 ? on : 0, signalR: shift > 0 ? on : 0, spin: t.wheelAngle, head: sky.night > 0.3 ? 3 : 0.12, tail: t.braking ? 2.4 : sky.night > 0.3 ? 0.6 : 0.08,
    }, false, t.lod);
  }

  // the nearest signs and headlights feed the volumetric pass
  const near = [], ax = car.x - origin[0], az = car.z - origin[1];
  for (const c of chunks.values()) for (const l of c.lights) {
    const x = l.p[0] + c.origin[0] - origin[0], z = l.p[2] + c.origin[1] - origin[1];
    near.push({ d: Math.hypot(x - ax, z - az + 30), pos: [x, l.p[1], z, 16], color: l.color });
  }
  const beam = (x, z, on) => on && near.push({ d: Math.hypot(x - ax, z - az) - 40, pos: [x, 0.75, z - 2.4, -38], color: [0.75, 0.82, 1] });
  beam(ax, az, lightsOn());
  for (const t of traffic.cars) { const x = t.u - origin[0], z = -t.v - origin[1]; if (Math.hypot(x - ax, z - az) < 70) beam(x, z, sky.night > 0.3); }
  const lights = near.sort((a, b) => a.d - b.d).slice(0, 14);
  items.push(...droneItems(drones, droneModels, origin, -car.z));
  if (sky.flash > 0.25) items.push({ geo: bolt, model: translate(car.x + boltSide * 60 - origin[0], 0, car.z - 150 - origin[1]), noShadow: true, noMirror: true });
  if (spray) renderer.release(spray);
  const wetCars = traffic.cars.filter((t) => Math.abs(-t.v - car.z) < 45).slice(0, 6).map((t) => ({ x: t.u, z: -t.v, speed: t.speed }));
  spray = waterSpray([{ x: car.x, z: car.z, speed: car.v }, ...wetCars], origin);
  if (spray) batches.push({ batch: spray, offset: [0, 0, 0], transparent: true, shadow: false, mirror: false });
  for (const b of impactBatches) renderer.release(b);
  impactBatches = [];
  const debris = impact.instances(origin);
  for (const [data, transparent] of [[debris.solid, false], [debris.soft, true]]) {
    if (!data.length) continue;
    const batch = renderer.batch(units.box, new Float32Array(data));
    impactBatches.push(batch);
    batches.push({ batch, offset: [0, 0, 0], transparent, shadow: false, mirror: !transparent });
  }
  return { items, batches, lights };
}

function camera(dt, origin) {
  const driving = screen === 'drive' || screen === 'pause';
  const aspect = window.innerWidth / window.innerHeight, portrait = aspect < 1;
  let eye, target, up = [0, 1, 0], fov = portrait ? 1.25 : 1.02, shift = 0;
  // the chase camera looks between where the nose points and where the car is actually going
  const sim = car.sim, slide = sim.vx > 5 ? Math.atan2(sim.vy, sim.vx) : 0;
  const turn = Math.atan2(Math.sin(car.heading + slide * 0.6 - camHeading), Math.cos(car.heading + slide * 0.6 - camHeading));
  camHeading += turn * (1 - Math.exp(-5 * dt));
  const cx = car.x - origin[0], cz = car.z - origin[1], y = car.y;
  if (driving) {
    const goal = CAMERAS[settings.camera] === 'Cockpit' ? 1 : 0;
    view.blend = view.blend === null ? goal : damp(view.blend, goal, 7, dt);
    view.gx = damp(view.gx, clamp(sim.ax / 9.81, -2.5, 2.5), 6, dt);
    view.gy = damp(view.gy, clamp(sim.ay / 9.81, -2.5, 2.5), 6, dt);
    const frame = (h) => {
      const fx = Math.sin(h), fz = -Math.cos(h);
      return (forward, side, high) => [cx + fx * forward - fz * side, y + high + car.slope * forward, cz + fz * forward + fx * side];
    };
    // cockpit: the head moves against the acceleration and looks into the corner
    const inside = frame(car.heading), head = [-0.12 - view.gx * 0.035, -0.34 - view.gy * 0.028, 1.34 + car.heave];
    const inEye = inside(...head), inTarget = inside(30, -0.34 + car.steer * 6, 1.0 + car.pitch * 20);
    // chase: falls back under power, closes in under braking, rides the suspension
    const chase = frame(camHeading), buzz = Math.sin(car.distance * 2.3) * Math.min(car.v / 90, 1) * 0.012;
    const outEye = chase(-7.2 - view.gx * 0.35 - car.v * 0.006, -view.gy * 0.18, 2.7 + car.heave * 0.8 + buzz), outTarget = chase(7, 0, 1.0 + car.heave * 0.4);
    const road = city.constrain(...city.unwarp(outEye[0] + origin[0], outEye[2] + origin[1]), car.y, -2.6); // stay out of walls
    if (road.hit) { const [x, z] = city.warp(road.u, road.v); outEye[0] = x - origin[0]; outEye[2] = z - origin[1]; }
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * view.blend);
    eye = mix(outEye, inEye); target = mix(outTarget, inTarget);
    const jolt = impact.offset();
    eye = eye.map((v, i) => v + jolt[i]); target = target.map((v, i) => v + jolt[i] * 0.4);
    const roll = car.roll * (0.35 + 0.65 * view.blend);
    up = [-Math.sin(roll) * Math.cos(car.heading), Math.cos(roll), -Math.sin(roll) * Math.sin(car.heading)];
    shift = portrait ? 0.08 + 0.02 * view.blend : 0.4 - 0.26 * view.blend;
    fov += 0.08 * view.blend + Math.min(car.v / 66, 1) * 0.12;
  } else {
    view.blend = null;
    if (screen !== 'garage' || spin) orbit += dt * 0.14;
    const d = screen === 'garage' ? 6.8 * zoom : 8.4;
    eye = [cx + Math.sin(orbit) * d, y + (screen === 'garage' ? 1.9 : 2.2), cz + Math.cos(orbit) * d];
    target = [cx, y + 0.9, cz];
    if (!portrait) {
      const right = [Math.cos(orbit), 0, -Math.sin(orbit)], o = screen === 'garage' ? (window.innerWidth > 700 ? 1.2 : 0) : -2.3;
      eye[0] += right[0] * o; eye[2] += right[2] * o; target[0] += right[0] * o; target[2] += right[2] * o;
    } else shift = 0.3;
  }
  const projection = perspective(fov, aspect, 0.2, 1500);
  projection[9] = -shift;
  const viewProj = mul(projection, lookAt(eye, target, up));
  return { eye, viewProj, mirrorViewProj: chain(viewProj, translate(0, 2 * y, 0), scale(1, -1, 1)) };
}

function magPanel() {
  const e = Math.round(((car.energy ?? tune.capacity) / tune.capacity) * 100), low = e < 20;
  const state = car.mag ? 'ACTIVE' : car.regen > 0 && e < 100 ? 'RECHARGING' : 'STANDBY';
  $('mag').classList.toggle('on', !!car.mag);
  $('mag-title').textContent = `MAGNETIC MODE: ${car.mag ? 'ON' : 'OFF'}`;
  $('mag-bar').style.width = `${e}%`;
  $('mag-bar').style.background = low ? '#ff2d6f' : car.regen > 1 ? '#7dff9b' : '#19e6ff';
  $('mag-info').textContent = `${state} · ${e}% of ${tune.capacity}${low ? ' · LOW ENERGY' : ''}\nUse ${(car.drain ?? 0).toFixed(1)}/s · Regen ${(car.regen ?? 0).toFixed(1)}/s\nSuspension ${car.mag && tune.magSusp ? 'ON' : 'OFF'} · Height ${Math.round((car.lift ?? 0) * 100)} cm\nLevitation ${car.mag && tune.magSusp ? 'ACTIVE' : 'INACTIVE'}\nWeather: ${sky.label}\nAWD hybrid · Boost (B) ${car.boost ? 'ON' : 'OFF'}\nAero ${Math.round((car.aero ?? 0) * 100)}%${(car.airbrake ?? 0) > 0.5 ? ' · AIRBRAKE' : ''}`;
}
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  let controls = { throttle: 0 };
  if (screen !== 'pause') {
    clock += dt; sky = environment.update(settings, dt);
    stepDrones(drones, -car.z, dt);
    impact.step(dt, car);
    flashEl.style.opacity = String(screen === 'drive' ? impact.flash : 0);
    for (const strike of environment.takeStrikes()) { boltSide = strike.side; if (settings.sound) audio.thunder(strike.distance); }
    glass(sky.rain, screen === 'drive' && CAMERAS[settings.camera] === 'Cockpit', dt);
  }
  if (screen === 'drive') {
    accumulator += dt;
    while (accumulator >= STEP) { controls = update(STEP); accumulator -= STEP; }
    traffic.count = trafficCount();
    draftTimer += dt;
    if (draftTimer > 2) { draftTimer = 0; saveDraft(); }
    if ((toastTimer -= dt) <= 0) $('toast').hidden = true;
  } else if (screen === 'menu' || screen === 'garage' || screen === 'settings') {
    traffic.time += dt;
  }
  if (screen !== 'history' && screen !== 'stats') {
    stream();
    const origin = [car.x, car.z], cam = camera(dt, origin);
    const fx = Math.sin(car.heading), fz = -Math.cos(car.heading), pos = [];
    for (const side of [-0.68, 0.68]) pos.push(fx * 2.25 - fz * side, car.y + 0.58, fz * 2.25 + fx * side);
    renderer.render({
      ...scene(cam, origin), viewProj: cam.viewProj, mirrorViewProj: cam.mirrorViewProj, eye: cam.eye, sky, time: clock, plane: car.y, origin, fx: { ...settings, volumetric: settings.volumetric !== 'off', motionBlur: settings.motionBlur !== 'off' && screen === 'drive', speed: car.v, car: [car.x - origin[0], car.y + 0.7, car.z - origin[1]], forward: [Math.sin(car.heading), -Math.cos(car.heading)] },
      focus: [fx * 30, car.y, fz * 30],
      lamps: { pos: new Float32Array(pos), dir: [fx * 0.995, car.slope - 0.1, fz * 0.995], power: lightsOn() ? (sky.night < 0.9 ? 0.4 : 0.8) : 0 },
    });
  }
  if (!$('hud').hidden) {
    dashboard.draw(car, dt);
    const lit = clock * 1.6 % 1 < 0.55;
    $('hud-speed').textContent = `${lit && car.indicator < 0 ? '◀ ' : ''}${Math.round(car.v * 3.6)}${lit && car.indicator > 0 ? ' ▶' : ''}`;
    $('hud-distance').textContent = formatDistance(car.distance);
    $('hud-time').textContent = formatDuration(car.time);
    const live = car.time > 0 ? (car.distance / car.time) * 3.6 : 0;
    $('hud-max').textContent = `${Math.round(car.maxSpeed * 3.6)} / ${Math.round(live)}`;
    $('hud-record').textContent = `${formatDistance(Math.max(best.longest, car.distance))} · ${Math.round(Math.max(best.maxSpeed, car.maxSpeed * 3.6))} km/h`;
    $('hud-session').textContent = best.count + 1;
  }
  if (!$('hud').hidden) { magPanel(); telemetry(car, settings, dt); }
  audio.update(car, controls.throttle, screen === 'drive' && settings.sound);
  frames++; fpsTime += dt;
  if (fpsTime >= 1) { fps = frames / fpsTime; frames = 0; fpsTime = 0; }
  requestAnimationFrame(frame);
}

// Test hook used by the browser tests.
window.__sim = {
  get car() { return car; }, get city() { return city; }, get traffic() { return traffic; }, get screen() { return screen; },
  get fps() { return fps; }, get needle() { return dashboard.shown.speed; }, get chunks() { return chunks.size; }, get stats() { return renderer.stats; },
  get drones() { return drones.drones; }, get pooled() { return renderer.pool.length; },
  teleport(u, v, heading = 0, y = 0) { [car.x, car.z] = city.warp(u, v); car.heading = camHeading = heading; car.y = y; car.v = 0; stream(true); traffic = createTraffic(city, traffic.count, 9, playerState()); },
};

sky = environment.update(settings, 0);
resetWorld(city.S >>> 0);
stream(true);
show('menu');
requestAnimationFrame(frame);
