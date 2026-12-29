import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, stepCar, ackermann } from '../js/physics.js';
import { createTraffic, stepTraffic, resolveContact } from '../js/traffic.js';
import { createCity, B } from '../js/city.js';
import { createStore, makeRecord, formatDistance, summarize } from '../js/storage.js';

const run = (car, input, seconds) => { for (let i = 0; i < seconds * 120; i++) stepCar(car, input, 1 / 120); return car; };

test('accelerates through gears, a hypercar pace, never past 340 km/h', () => {
  const car = createCar();
  run(car, { throttle: 1 }, 120);
  assert.ok(car.v * 3.6 > 300 && car.v * 3.6 <= 340.001);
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

test('one-way traffic flows without overlapping', () => {
  const player = { u: 1.75, v: 0, speed: 0 }, t = createTraffic(createCity('neon'), 30, 3, player);
  let overlaps = 0;
  for (let i = 0; i < 300 * 30; i++) {
    player.speed = 25; player.v += 25 / 30;
    stepTraffic(t, player, 1 / 30);
    for (let a = 0; a < t.cars.length; a++) for (let b = a + 1; b < t.cars.length; b++) if (Math.hypot(t.cars[a].u - t.cars[b].u, t.cars[a].p - t.cars[b].p) < 1.6) overlaps++;
    assert.ok(t.cars.every((c) => c.dv > 0.9));
  }
  assert.ok(t.cars.length >= 15 && overlaps < 50, `${t.cars.length} cars, ${overlaps} overlaps`);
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

test('steering: progressive, returns to centre, calmer at speed, Ackermann', () => {
  for (const s of [-1, 1]) {
    const slow = run(Object.assign(createCar(), { v: 8 }), { throttle: 0.2, steer: s }, 0.05);
    assert.ok(Math.abs(slow.steer) < 0.03); // no instant jump
    run(slow, { throttle: 0.2, steer: s }, 1);
    const fast = run(Object.assign(createCar(), { v: 50 }), { throttle: 0.5, steer: s }, 1);
    assert.ok(Math.sign(slow.steer) === s && Math.abs(fast.steer) < Math.abs(slow.steer) / 4);
    assert.ok(Math.abs(fast.latAccel) <= 13.1 && fast.indicator === s);
    run(fast, {}, 3);
    assert.ok(Math.abs(fast.steer) < 0.002 && fast.indicator === 0);
  }
  const [l, r] = ackermann(0.3);
  assert.ok(r > l && l > 0);
});

test('light traffic leaves room to overtake at speed', () => {
  for (const seed of [1, 7, 42]) {
    const player = { u: 1.75, v: 0, speed: 0 }, t = createTraffic(createCity('neon'), 18, seed, player);
    let samples = 0, walls = 0;
    for (let i = 0; i < 240 * 30; i++) {
      player.speed = 45; player.v += 45 / 30;
      stepTraffic(t, player, 1 / 30);
      if (i % 30) continue;
      samples++;
      // lanes blocked in any 20 m slice ahead of the player
      if (t.cars.some((c) => c.p > player.v && t.cars.filter((o) => Math.abs(o.p - c.p) < 10).length > 3)) walls++;
    }
    assert.ok(walls / samples < 0.02, `seed ${seed}: ${walls}/${samples}`);
    assert.ok(t.cars.length >= 6 && t.cars.length <= 18, `${t.cars.length}`);
  }
});
