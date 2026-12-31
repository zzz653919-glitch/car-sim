// The ten handling checks, run on the same physics code the game uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, stepCar, shiftGear, aeroBalance } from '../js/physics.js';
import { setup } from '../js/vehicle/modes.js';
import { puddleAt, surfaceGrip } from '../js/vehicle/surface.js';
import { fade } from '../js/vehicle/brakes.js';
import { createCity, HALF } from '../js/city.js';

const run = (car, input, s, watch) => { for (let i = 0; i < s * 120; i++) { stepCar(car, input, 1 / 120); watch?.(car); } return car; };
const at = (kmh) => Object.assign(createCar(), { v: kmh / 3.6 });
const sideslip = (c) => Math.abs(Math.atan2(c.sim.vy, Math.abs(c.sim.vx)));
const stopping = (input, from = 200) => {
  const c = at(from);
  run(c, {}, 0.05);
  const x = c.x, z = c.z;
  let t = 0, locked = false, abs = false;
  while (c.v > 0 && t < 30) { stepCar(c, { ...input, brake: 1 }, 1 / 120); t += 1 / 120; locked ||= c.wheels.some((w) => w.locked); abs ||= c.absActive; }
  return { car: c, distance: Math.hypot(c.x - x, c.z - z), drift: Math.abs(c.x - x), locked, abs };
};

test('1. low speed: small input turns a little, more input turns tighter, the inner wheel more', () => {
  const radius = (steer) => { const c = run(at(20), { throttle: 0.15, steer }, 3); return c.v / c.yaw; };
  const r = [0.15, 0.4, 0.7, 1].map(radius);
  for (let i = 1; i < r.length; i++) assert.ok(r[i] < r[i - 1], `radius must shrink: ${r}`);
  assert.ok(r[0] > 40 && r[3] < 9, `${r}`);
});

test('2. high speed: full steering at 250 km/h in every assisted mode does not spin', () => {
  for (const mode of ['road', 'sport', 'track']) {
    let worst = 0;
    run(at(250), { throttle: 0.4, steer: 1, mode }, 3, (c) => { worst = Math.max(worst, sideslip(c)); });
    assert.ok(worst < 0.2, `${mode}: sideslip ${worst}`);
  }
  const c = run(at(300), { throttle: 0.6 }, 3);
  assert.ok(Math.abs(c.x) < 0.01 && Math.abs(c.yaw) < 1e-3, 'runs dead straight');
});

test('3. sharp turn: cornering force is limited by the tyres and the car settles afterwards', () => {
  let peak = 0;
  const c = run(at(90), { throttle: 0.3, steer: 1 }, 3, (k) => { peak = Math.max(peak, Math.abs(k.latAccel)); });
  assert.ok(peak > 11 && peak < 22, `${peak} m/s²`);
  run(c, { throttle: 0.2 }, 3);
  assert.ok(Math.abs(c.yaw) < 0.02 && Math.abs(c.steer) < 0.005);
});

test('4. braking from speed: straight, ABS shortens the stop, without it the wheels lock', () => {
  const on = stopping({ mode: 'sport' }), off = stopping({ mode: 'expert', custom: { expert: { abs: 0 } } });
  assert.ok(on.drift < 0.5 && on.abs && !on.locked, `${JSON.stringify([on.drift, on.abs, on.locked])}`);
  assert.ok(off.locked && !off.abs);
  assert.ok(on.distance < off.distance, `${on.distance} < ${off.distance}`);
  assert.ok(on.distance > 70 && on.distance < 140, `${on.distance} m from 200 km/h`);
});

test('5. braking while cornering: the two share the grip', () => {
  const straight = at(140), turning = at(140);
  run(turning, { steer: 0.7, throttle: 0.2 }, 0.8);
  const before = turning.v;
  run(straight, { brake: 1 }, 1);
  let worst = 0, locked = false;
  run(turning, { brake: 1, steer: 0.7 }, 1, (c) => { worst = Math.max(worst, sideslip(c)); locked ||= c.wheels.some((w) => w.locked); });
  assert.ok(before - turning.v < 140 / 3.6 - straight.v, 'less deceleration while turning');
  assert.ok(Math.abs(turning.yaw) > 0.05 && worst < 0.25 && !locked, `yaw ${turning.yaw}, sideslip ${worst}`);
});

test('6. traction: without control the wheels spin, with it they do not', () => {
  const spin = (tc) => { let worst = 0; run(createCar(), { throttle: 1, mode: 'expert', custom: { expert: { tc } }, wet: 0.9, rain: 0.85 }, 2, (c) => { worst = Math.max(worst, ...c.wheels.map((w) => w.slipRatio)); }); return worst; };
  assert.ok(spin(0) > 0.6, `${spin(0)}`);
  assert.ok(spin(3) < spin(0) / 2, `${spin(3)}`);
});

test('7. dry, wet, heavy rain and puddles give less and less grip', () => {
  const g = [surfaceGrip(0.03, 0, 0, 20), surfaceGrip(0.55, 0.4, 0, 20), surfaceGrip(0.9, 0.85, 0, 20), surfaceGrip(0.9, 0.85, 1, 20), surfaceGrip(0.9, 0.85, 1, 70)];
  for (let i = 1; i < g.length; i++) assert.ok(g[i] < g[i - 1], `${g}`);
  const dry = stopping({}).distance, wet = stopping({ wet: 0.9, rain: 0.85 }).distance;
  assert.ok(wet > dry * 1.2, `dry ${dry}, wet ${wet}`);
  let water = 0;
  for (let z = 0; z < 2000; z++) if (puddleAt(1.7, -z, 0.9) > 0.5) water++;
  assert.ok(water > 40 && water < 1600, `${water}`);
  assert.equal(puddleAt(1.7, -5, 0.03), 0);
});

test('8. driving modes change physical behaviour, not only the label', () => {
  const measure = (mode) => {
    const early = run(createCar(), { throttle: 1, mode }, 0.05), turn = run(at(100), { throttle: 0.3, steer: 1, mode }, 0.15), lean = run(at(100), { throttle: 0.3, steer: 0.6, mode }, 2);
    return { pedal: early.sim.pedal, steer: turn.wheel, roll: Math.abs(lean.sim.body.roll), aero: run(at(200), { mode }, 2).downforce.total };
  };
  const road = measure('road'), sport = measure('sport'), track = measure('track');
  assert.ok(road.pedal < sport.pedal && sport.pedal < track.pedal);
  assert.ok(road.steer < sport.steer && sport.steer < track.steer);
  assert.ok(road.roll > sport.roll && sport.roll > track.roll);
  assert.ok(road.aero < track.aero);
  assert.equal(setup('road', { road: { tc: 0 } }).tc, 3, 'road aids are fixed');
  assert.equal(setup('expert', { expert: { tc: 2, bias: 0.66 } }).bias, 0.66);
});

test('9. suspension and aerodynamics: dive, squat, roll, downforce with speed', () => {
  const brake = run(at(150), { brake: 1 }, 0.6);
  const front = (c) => c.wheels[0].compression + c.wheels[1].compression, rear = (c) => c.wheels[2].compression + c.wheels[3].compression;
  assert.ok(front(brake) > rear(brake) + 0.02 && brake.pitch < 0, 'nose dives');
  assert.ok(brake.wheels[0].load > brake.wheels[2].load * 1.5);
  const launch = run(createCar(), { throttle: 1 }, 1);
  assert.ok(launch.pitch > 0 && rear(launch) > front(launch), 'rear squats');
  const right = run(at(100), { throttle: 0.3, steer: 0.7 }, 1.5);
  assert.ok(right.wheels[0].load > right.wheels[1].load && right.wheels[2].load > right.wheels[3].load && right.roll > 0, 'outer wheels loaded');
  const down = [50, 150, 300].map((v) => run(at(v), { throttle: 0.5 }, 0.5));
  assert.ok(down[0].downforce.total < down[1].downforce.total && down[1].downforce.total < down[2].downforce.total);
  assert.ok(down[2].drag > 3000 && aeroBalance(down[2]) > 0.35 && aeroBalance(down[2]) < 0.5);
  assert.ok(run(at(250), { brake: 1 }, 0.5).airbrake > 0.9);
  const rest = run(createCar(), {}, 2);
  assert.ok(Math.abs(rest.wheels.reduce((s, w) => s + w.load, 0) - 1480 * 9.81) < 50, 'loads add up to the weight');
});

test('10. physical limits: top speed, heat, fade, wear, gears, barriers, stability', () => {
  const top = run(createCar(), { throttle: 1 }, 90);
  assert.ok(top.v * 3.6 > 320 && top.v * 3.6 <= 340.01);
  const hot = run(at(120), { throttle: 0.5, steer: 0.8 }, 10);
  assert.ok(hot.wheels[0].temp > 70 && hot.wheels[0].wear > 0, `${hot.wheels[0].temp}`);
  assert.ok(hot.wheels[0].temp > hot.wheels[1].temp, 'the outer tyre works harder');
  assert.ok(stopping({}, 300).car.wheels[0].brakeTemp > 250);
  assert.ok(fade(950) < 0.75 && fade(500) === 1);
  const manual = run(createCar(), { throttle: 1, manual: true }, 6);
  assert.equal(manual.gear, 1);
  assert.ok(manual.rpm >= 6900 && manual.v * 3.6 < 140, 'rev limiter holds first gear');
  assert.equal(shiftGear(manual, 1), '');
  assert.equal(manual.gear, 2);
  const fast = at(300);
  run(fast, {}, 0.1);
  fast.shift = 0; fast.gear = 4;
  assert.equal(shiftGear(fast, -1), 'Too fast for that gear', 'no over-revving downshift');
  const city = createCity('neon'), wall = Object.assign(createCar(), { x: 6, v: 40, heading: 0.4 });
  for (let i = 0; i < 360; i++) { stepCar(wall, { throttle: 0.3 }, 1 / 120, true, city); assert.ok(Math.abs(wall.x) < HALF); }
  assert.ok(wall.v < 40 && Math.cos(wall.heading) > 0.9, `${wall.v} ${wall.heading}`);
  const coarse = createCar();
  for (let i = 0; i < 600; i++) stepCar(coarse, { throttle: 1, steer: i % 120 < 60 ? 1 : -1, mode: 'expert' }, 1 / 30);
  assert.ok(Number.isFinite(coarse.v + coarse.x + coarse.yaw) && coarse.v < 100);
});
