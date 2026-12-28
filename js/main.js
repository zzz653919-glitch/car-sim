import { Renderer, SKIES } from './renderer.js';
import { buildChunk } from './world.js';
import { vehicleModel, wheelMesh, STYLES } from './models.js';
import { createCar, stepCar } from './physics.js';
import { createTraffic, stepTraffic, resolveContact } from './traffic.js';
import { createStore, makeRecord, formatDistance, formatDuration, MIN_DISTANCE } from './storage.js';
import { Dashboard } from './dashboard.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { $, PAINTS, renderHistory, renderStats, renderSettings, renderGarage, confirmDialog } from './ui.js';
import { ROAD, centerX, roadHeading } from './config.js';
import { chain, translate, rotX, rotY, rotZ, perspective, lookAt, mul, damp } from './math.js';

const DENSITY = { off: 0, light: 9, medium: 18, heavy: 28 };
const CAMERAS = ['Chase', 'Far', 'Driver', 'Bumper'];
const STEP = 1 / 120;

let backend;
try { backend = window.localStorage; } catch { backend = { getItem: () => null, setItem: () => { throw new Error(); }, removeItem() {} }; }
const store = createStore(backend);
store.recoverDraft();
const settings = store.settings();

let renderer;
try { renderer = new Renderer($('scene')); } catch (error) { $('fatal').hidden = false; $('fatal').textContent = `Cannot start 3D graphics: ${error.message}`; throw error; }
renderer.setQuality(settings.quality);

const models = Object.fromEntries(['sport', 'hatch', 'suv', 'truck', 'bus'].map((kind) => {
  const m = vehicleModel(kind);
  return [kind, { ...m, geo: renderer.upload(m.mesh), wheel: renderer.upload(wheelMesh(m.wheelR, kind === 'truck' || kind === 'bus' ? 0.34 : 0.25)) }];
}));

const dashboard = new Dashboard($('cluster'));
const audio = createAudio();
const chunks = new Map();
let car = createCar(), traffic = createTraffic(DENSITY[settings.traffic]);
let screen = 'menu', session = null, accumulator = 0, last = performance.now(), orbit = 0.6, camHeading = car.heading;
let lightsOverride = null, toastTimer = 0, draftTimer = 0, hitCooldown = 0, frames = 0, fpsTime = 0, fps = 60;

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
  if (name === 'pause') $('pause-info').textContent = `${formatDistance(car.distance)} · ${formatDuration(car.time)}${car.distance < MIN_DISTANCE ? ' · too short to save yet' : ''}`;
}

function change(key, value) {
  settings[key] = value;
  store.saveSettings(settings);
  if (key === 'quality') renderer.setQuality(value);
  if (key === 'traffic') traffic = createTraffic(DENSITY[value]);
  if (key === 'headlights') lightsOverride = null;
}

function resetWorld() {
  car = createCar();
  traffic = createTraffic(DENSITY[settings.traffic], Date.now() % 100000);
  camHeading = car.heading;
  accumulator = 0;
}

const record = () => makeRecord({ start: session.start, end: Date.now(), distance: car.distance, maxSpeed: car.maxSpeed, duration: car.time });
function saveDraft() {
  if (session && car.distance >= MIN_DISTANCE) store.saveDraft({ ...record(), id: session.id });
}
function startDrive() {
  resetWorld();
  const start = Date.now();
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
const lightsOn = () => lightsOverride ?? (settings.headlights === 'on' || (settings.headlights === 'auto' && SKIES[settings.time].night > 0));
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; toastTimer = 1.4; }

const input = createInput({
  driving: () => screen === 'drive' || screen === 'pause',
  camera: nextCamera,
  lights: () => { lightsOverride = !lightsOn(); toast(`Headlights ${lightsOverride ? 'on' : 'off'}`); },
  pause,
  back: () => { if (screen !== 'menu') show('menu'); },
});

$('start').onclick = startDrive;
$('pause-button').onclick = pause;
$('camera-button').onclick = nextCamera;
$('resume').onclick = () => show('drive');
$('end-drive').onclick = endDrive;
$('clear-history').onclick = () => confirmDialog('Clear all driving history? This cannot be undone.', () => { store.clear(); renderHistory(store); }, 'Clear history');
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => show(b.dataset.go);
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'drive') pause(); });
window.addEventListener('pagehide', saveDraft);

function update(dt) {
  const controls = input.read();
  stepCar(car, controls, dt, settings.laneAssist);
  const s = -car.z, me = { s, d: car.x - centerX(s), v: car.v };
  stepTraffic(traffic, me, dt);
  hitCooldown -= dt;
  if (resolveContact(traffic, me, car) && hitCooldown <= 0) { toast('Collision'); hitCooldown = 2; }
  return controls;
}

function scene() {
  const origin = car.z, s = -car.z, items = [], paint = PAINTS[settings.paint]?.[1] ?? PAINTS[0][1];
  const current = Math.floor(s / ROAD.chunk);
  for (let i = current - 2; i <= current + 7; i++) {
    if (!chunks.has(i)) {
      const c = buildChunk(i);
      chunks.set(i, { origin: c.origin, ground: renderer.upload(c.ground), marks: renderer.upload(c.marks), props: renderer.upload(c.props) });
      break; // at most one new chunk per frame after start-up
    }
  }
  for (const [i, c] of chunks) {
    if (i < current - 2 || i > current + 7) { [c.ground, c.marks, c.props].forEach((g) => renderer.free(g)); chunks.delete(i); continue; }
    const model = translate(0, 0, -c.origin - origin), noise = -(c.origin % 2000), far = i > current + 1;
    items.push({ geo: c.ground, model, noise, noShadow: true }, { geo: c.marks, model, noShadow: true, decal: true }, { geo: c.props, model, noShadow: far });
  }

  const add = (kind, x, z, heading, color, state) => {
    const m = models[kind], base = chain(translate(x, 0, z - origin), rotY(-heading));
    const body = chain(base, translate(0, state.heave + 0.5, 0), rotZ(state.roll), rotX(state.pitch), translate(0, -0.5, 0));
    items.push({ geo: m.geo, model: body, paint: color, head: state.head, tail: state.tail });
    for (const [wx, wz, front] of m.wheels) {
      items.push({ geo: m.wheel, model: chain(base, translate(wx, m.wheelR, wz), rotY((front ? -state.steer : 0) + (wx < 0 ? Math.PI : 0)), rotX(wx < 0 ? state.spin : -state.spin)) });
    }
  };
  const night = SKIES[settings.time].night, on = lightsOn();
  add('sport', car.x, car.z, car.heading, paint, {
    heave: car.heave, roll: car.roll, pitch: car.pitch, steer: car.steer, spin: car.wheelAngle,
    head: on ? 3 : 0.12, tail: car.braking && screen === 'drive' ? 2.2 : on ? 0.55 : 0.08,
  });
  for (const t of traffic.cars) {
    if (t.s - s > 520 || t.s - s < -90) continue;
    add(t.kind, centerX(t.s) + t.d, -t.s, roadHeading(t.s), t.color, {
      heave: 0, roll: 0, pitch: 0, steer: 0, spin: t.wheelAngle, head: night ? 3 : 0.12, tail: t.braking ? 2.2 : night ? 0.55 : 0.08,
    });
  }
  return items;
}

function camera(dt) {
  const driving = screen === 'drive' || screen === 'pause';
  const aspect = window.innerWidth / window.innerHeight, portrait = aspect < 1;
  let eye, target, fov = portrait ? 1.22 : 0.98, shift = 0;
  camHeading = damp(camHeading, car.heading, 5, dt);
  if (driving) {
    const mode = CAMERAS[settings.camera], speedFov = Math.min(car.v / 66, 1) * 0.12;
    const fx = Math.sin(mode === 'Driver' || mode === 'Bumper' ? car.heading : camHeading);
    const fz = -Math.cos(mode === 'Driver' || mode === 'Bumper' ? car.heading : camHeading);
    const at = (forward, side, y) => [car.x + fx * forward - fz * side, y, fz * forward + fx * side];
    if (mode === 'Chase') { eye = at(-7.6, 0, 3); target = at(6, 0, 0.9); shift = portrait ? 0.08 : 0.42; }
    else if (mode === 'Far') { eye = at(-15, 0, 6.5); target = at(8, 0, 0.5); shift = 0.12; }
    else if (mode === 'Driver') { eye = at(0.05, -0.32, 1.57 + car.heave); target = at(30, -0.3, 0.9 + car.pitch * 20); shift = 0.12; }
    else { eye = at(2.45, 0, 0.85 + car.heave); target = at(30, 0, 0.6 + car.pitch * 20); shift = 0.1; }
    fov += speedFov;
  } else {
    orbit += dt * 0.16;
    const d = screen === 'garage' ? 6.6 : 8.2;
    eye = [car.x + Math.sin(orbit) * d, screen === 'garage' ? 1.9 : 2.3, Math.cos(orbit) * d];
    target = [car.x, 0.7, 0];
    if (!portrait) { // keep the car clear of the menu panel
      const right = [Math.cos(orbit), 0, -Math.sin(orbit)], o = screen === 'garage' ? 0 : -2.2;
      eye[0] += right[0] * o; eye[2] += right[2] * o; target[0] += right[0] * o; target[2] += right[2] * o;
    } else shift = 0.3;
  }
  const projection = perspective(fov, aspect, 0.25, 1400);
  projection[9] = -shift; // lift the horizon so the dashboard does not hide the car
  return { eye, viewProj: mul(projection, lookAt(eye, target)) };
}

function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  let controls = { throttle: 0 };
  if (screen === 'drive') {
    accumulator += dt;
    while (accumulator >= STEP) { controls = update(STEP); accumulator -= STEP; }
    draftTimer += dt;
    if (draftTimer > 2) { draftTimer = 0; saveDraft(); }
    if ((toastTimer -= dt) <= 0) $('toast').hidden = true;
  }
  if (screen !== 'history' && screen !== 'stats') {
    const cam = camera(dt), sky = SKIES[settings.time];
    // Headlight beams start at the player's lamps.
    const fx = Math.sin(car.heading), fz = -Math.cos(car.heading), pos = [];
    for (const side of [-0.65, 0.65]) pos.push(car.x + fx * 2.45 - fz * side, 0.72, fz * 2.45 + fx * side);
    renderer.render({
      items: scene(), viewProj: cam.viewProj, eye: cam.eye, sky,
      focus: [car.x + fx * 25, 0, fz * 25],
      lamps: { pos: new Float32Array(pos), dir: [fx * 0.995, -0.1, fz * 0.995], power: lightsOn() ? (sky.night < 1 ? 0.45 : 1) : 0 },
    });
  }
  if (!$('hud').hidden) {
    dashboard.draw(car, dt);
    $('hud-speed').textContent = Math.round(car.v * 3.6);
    $('hud-distance').textContent = formatDistance(car.distance);
    $('hud-time').textContent = formatDuration(car.time);
  }
  audio.update(car, controls.throttle, screen === 'drive' && settings.sound);
  frames++; fpsTime += dt;
  if (fpsTime >= 1) { fps = frames / fpsTime; frames = 0; fpsTime = 0; }
  requestAnimationFrame(frame);
}

// Read-only hook used by the browser tests.
window.__sim = { get car() { return car; }, get traffic() { return traffic; }, get screen() { return screen; }, get fps() { return fps; }, get needle() { return dashboard.shown.speed; }, update };

// Build the road around the start before the first frame.
for (let i = 0; i < 10; i++) scene();
show('menu');
requestAnimationFrame(frame);
