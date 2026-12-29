import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, stepCar, toggleMagnetic } from '../js/physics.js';
import { normalize, tuneFor, install, undo, bench, CATALOG } from '../js/upgrades.js';

const run = (car, input, s) => { for (let i = 0; i < s * 120; i++) stepCar(car, input, 1 / 120); return car; };
const full = () => { const g = normalize(); for (const k of ['engine', 'wheels', 'suspension', 'brakes']) install(g, k, CATALOG[k].length - 1); return g; };

test('everything is open from the start, incompatible parts are refused, previous setup returns', () => {
  const g = normalize();
  for (const [k, list] of Object.entries(CATALOG)) assert.ok(install(g, k, list.length - 1), k);
  undo(g); assert.equal(g.build.underglow, 0);
  g.car = 'sedan'; assert.ok(!install(g, 'spoiler', 1) && install(g, 'wheels', 5));
});
test('upgrades change real performance', () => {
  const a = bench(tuneFor(normalize())), b = bench(tuneFor(full()));
  assert.ok(b.sprint < a.sprint && b.braking < a.braking, JSON.stringify([a, b]));
});
test('magnetic mode: lifts, drains, regenerates and fails safe', () => {
  const tune = tuneFor(full()), car = run(createCar(), { tune }, 0.1);
  assert.ok(toggleMagnetic(car, tune) === '' && car.mag);
  run(car, { tune, throttle: 0.5 }, 4);
  assert.ok(car.lift > 0.05 && car.energy < tune.capacity && car.drain > 0);
  const e = car.energy; car.mag = false; run(car, { tune, brake: 1 }, 2); assert.ok(car.energy > e && car.lift < 0.05);
  car.energy = 0.2; car.mag = true; run(car, { tune, throttle: 1 }, 1);
  assert.ok(!car.mag && toggleMagnetic(car, tune) !== '');
  assert.ok(toggleMagnetic(createCar(), tuneFor(normalize())) !== '');
});
