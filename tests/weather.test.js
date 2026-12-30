import test from 'node:test';
import assert from 'node:assert/strict';
import { createWeather, WEATHERS } from '../js/weather.js';
import { createDrones, stepDrones, droneMesh, DRONES } from '../js/drones.js';

test('weather changes gradually, storms strike, thunder follows distance', () => {
  const w = createWeather(() => 0.5), settings = { weather: 'clear' };
  w.update(settings, 0);
  const first = w.update({ weather: 'storm' }, 1 / 60);
  assert.ok(first.rain < 0.02 && first.wet < 0.05);
  let flashes = 0, last;
  for (let i = 0; i < 3600; i++) { last = w.update({ weather: 'storm' }, 1 / 60); if (last.flash > 0.5) flashes++; }
  const strikes = w.takeStrikes();
  assert.ok(flashes && strikes.length >= 3 && last.wet > 0.95);
  assert.ok(strikes.every((s) => Math.abs(s.delay - s.distance / 343) < 1e-9));
  assert.equal(Object.keys(WEATHERS).length, 7);
});

test('drones fly smoothly inside the street corridor without overlapping', () => {
  const world = createDrones(18, 0);
  let player = 0, overlaps = 0, landed = false;
  for (let i = 0; i < 180 * 30; i++) {
    player += 30 / 30;
    stepDrones(world, player, 1 / 30);
    for (const [k, a] of world.drones.entries()) {
      assert.ok(Math.abs(a.x) <= 10 && a.y > 3 && a.y < 45);
      if (a.type === 'delivery' && a.y < 4.8) landed = true;
      for (const b of world.drones.slice(k + 1)) if (Math.hypot(a.x - b.x, a.y - b.y, a.v - b.v) < 1) overlaps++;
    }
  }
  assert.ok(landed, 'no delivery stop');
  assert.equal(overlaps, 0);
  for (const type of Object.keys(DRONES)) assert.ok(droneMesh(type).count > 100);
});
