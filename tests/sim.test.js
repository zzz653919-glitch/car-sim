import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, stepCar } from '../js/physics.js';
import { createTraffic, stepTraffic, resolveContact } from '../js/traffic.js';
import { createStore, makeRecord, formatDistance, summarize } from '../js/storage.js';
import { centerX } from '../js/config.js';

const run = (car, input, seconds) => { for (let i = 0; i < seconds * 120; i++) stepCar(car, input, 1 / 120); return car; };

test('accelerates through gears, never past 240 km/h', () => {
  const car = createCar();
  let t100 = 0;
  for (let i = 0; i < 120 * 120; i++) { stepCar(car, { throttle: 1 }, 1 / 120); if (!t100 && car.v * 3.6 >= 100) t100 = i / 120; }
  console.log('0-100 s', t100.toFixed(1), 'top', (car.v * 3.6).toFixed(0), 'gear', car.gear);
  assert.ok(t100 > 3 && t100 < 12);
  assert.ok(car.v * 3.6 > 200 && car.v * 3.6 <= 240.001);
  assert.equal(car.gear, 6);
  assert.ok(Math.abs(car.x - centerX(-car.z)) <= 7, 'stays on the road');
});

test('brakes to a complete stop and does not reverse', () => {
  const car = run(createCar(), { throttle: 1 }, 10);
  run(car, { brake: 1 }, 8);
  assert.equal(car.v, 0);
  const z = car.z; run(car, { brake: 1 }, 2); assert.equal(car.z, z);
});

test('distance matches movement; standing still adds nothing', () => {
  const car = run(createCar(), {}, 5);
  assert.equal(car.distance, 0);
  run(car, { throttle: 0.6 }, 30);
  assert.ok(car.distance >= -car.z - 0.5 && car.distance < -car.z * 1.03, `${car.distance} vs ${-car.z}`);
});

test('steering goes the right way and the rails hold', () => {
  for (const steer of [-1, 1]) {
    const car = run(createCar(), { throttle: 1 }, 4);
    run(car, { throttle: 0.5, steer }, 5);
    const offset = car.x - centerX(-car.z);
    assert.equal(Math.sign(offset), steer);
    assert.ok(Math.abs(offset) <= 6.86);
  }
});

test('traffic keeps apart and keeps moving for 5 minutes', () => {
  const t = createTraffic(28, 3), player = { s: 0, d: 0, v: 22 };
  let changes = 0;
  const lanes = new Map();
  for (let i = 0; i < 300 * 60; i++) {
    player.s += player.v / 60;
    stepTraffic(t, player, 1 / 60);
    for (const c of t.cars) { if (lanes.has(c) && lanes.get(c) !== c.lane) changes++; lanes.set(c, c.lane); }
    if (i % 30 === 0) for (const a of t.cars) for (const b of t.cars) {
      if (a !== b && Math.abs(a.d - b.d) < 1.9) assert.ok(Math.abs(a.s - b.s) >= (a.length + b.length) / 2, 'overlap');
    }
  }
  console.log('lane changes', changes, 'vehicles', t.cars.length);
  assert.ok(changes > 3 && t.cars.length >= 18);
});

test('running into a car separates the two and slows the player', () => {
  const car = createCar(); car.v = 30;
  const t = { cars: [{ s: 3, d: 0, v: 10, length: 4.7 }] };
  const me = { s: 0, d: 0, v: 30 };
  assert.ok(resolveContact(t, me, car));
  assert.ok(car.z > 1.6 && car.v <= 8.5);
});

test('history: save, reload, delete, clear, draft recovery, corrupt data', () => {
  const map = new Map(), backend = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const store = createStore(backend);
  const r = makeRecord({ start: 1000, end: 61000, distance: 1500, maxSpeed: 40, duration: 60 });
  assert.equal(r.avgSpeed, 90);
  assert.equal(r.maxSpeed, 144);
  store.add(r); store.add(makeRecord({ start: 2000, end: 3000, distance: 4, maxSpeed: 1, duration: 1 }));
  assert.equal(createStore(backend).list().length, 1);
  store.saveDraft(makeRecord({ start: 5000, end: 9000, distance: 200, maxSpeed: 20, duration: 20 }));
  assert.ok(store.recoverDraft());
  assert.equal(summarize(store.list()).distance, 1700);
  store.remove(r.id); assert.equal(store.list().length, 1);
  store.clear(); assert.equal(store.list().length, 0);
  map.set('roadsim.history.v1', '{oops'); assert.deepEqual(store.list(), []);
});

test('distance formatting', () => { assert.equal(formatDistance(999.9), '999 m'); assert.equal(formatDistance(1234), '1.23 km'); });
