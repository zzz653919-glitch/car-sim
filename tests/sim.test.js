import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, stepCar } from '../js/physics.js';
import { createTraffic, stepTraffic, resolveContact, signal } from '../js/traffic.js';
import { createCity, B } from '../js/city.js';
import { createStore, makeRecord, formatDistance, summarize } from '../js/storage.js';

const run = (car, input, seconds) => { for (let i = 0; i < seconds * 120; i++) stepCar(car, input, 1 / 120); return car; };

test('accelerates through gears, never past 240 km/h', () => {
  const car = createCar();
  run(car, { throttle: 1 }, 120);
  assert.ok(car.v * 3.6 > 200 && car.v * 3.6 <= 240.001);
  assert.equal(car.gear, 6);
});

test('brakes to a complete stop; reverse is a deliberate choice', () => {
  const car = run(createCar(), { throttle: 1 }, 8);
  run(car, { brake: 1 }, 8);
  assert.equal(car.v, 0);
  const z = car.z; run(car, { brake: 1 }, 2); assert.equal(car.z, z);
  car.reverse = true;
  run(car, { throttle: 1 }, 6);
  assert.ok(car.z > z && car.v <= 30 / 3.6 + 0.1);
});

test('distance comes from movement', () => {
  const car = run(createCar(), {}, 5);
  assert.equal(car.distance, 0);
  run(car, { throttle: 0.6 }, 20);
  assert.ok(Math.abs(car.distance + car.z) < 0.5);
});

test('signals never show green both ways', () => {
  const city = createCity('neon');
  for (let t = 0; t < 120; t += 0.25) assert.ok(signal(city, 2, 3, 'u', t) === 'red' || signal(city, 2, 3, 'v', t) === 'red');
});

test('city traffic flows, turns, stops at lights and avoids collisions', () => {
  const city = createCity('neon'), player = { u: 60, v: -5.25, y: 0, du: 1, dv: 0, speed: 0 };
  const t = createTraffic(city, 32, 3, player);
  let samples = 0, overlaps = 0, turns = 0, speed = 0, stops = 0;
  const axes = new Map();
  for (let i = 0; i < 600 * 30; i++) {
    stepTraffic(t, player, 1 / 30);
    for (const c of t.cars) {
      if (axes.has(c) && axes.get(c) !== c.axis) turns++;
      axes.set(c, c.axis);
      if (c.braking && c.speed < 0.5) stops++;
    }
    if (i % 30 === 0) for (let a = 0; a < t.cars.length; a++) {
      const A = t.cars[a]; samples++; speed += A.speed;
      for (let b = a + 1; b < t.cars.length; b++) {
        const C = t.cars[b];
        if (Math.abs(A.y - C.y) < 2 && Math.hypot(A.u - C.u, A.v - C.v) < 1.6) overlaps++;
      }
    }
  }
  console.log({ vehicles: t.cars.length, turns, meanKmh: +((speed / samples) * 3.6).toFixed(1), overlapRate: +(overlaps / samples).toFixed(4) });
  assert.ok(t.cars.length >= 24);
  assert.ok(turns > 50);
  assert.ok(speed / samples > 3);
  assert.ok(overlaps / samples < 0.01);
});

test('running into a car pushes the two apart', () => {
  const t = { cars: [{ u: 3, v: 0, y: 0, du: 1, dv: 0, speed: 5, length: 4.7 }] };
  const me = { u: 0, v: 0, y: 0, du: 1, dv: 0 };
  assert.ok(resolveContact(t, me));
  assert.ok(me.u < 0);
});

test('history: save, reload, delete, clear, draft recovery, corrupt data', () => {
  const map = new Map(), backend = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const store = createStore(backend);
  const r = makeRecord({ start: 1000, end: 61000, distance: 1500, maxSpeed: 40, duration: 60 });
  assert.equal(r.avgSpeed, 90);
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
