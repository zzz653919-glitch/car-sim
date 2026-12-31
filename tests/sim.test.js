import { drive, HANDLING } from '../js/traffic.js';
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

test('contact uses real widths: side brush pushes sideways, rear hit pushes back', () => {
  const t = { cars: [{ kind: 'sedan', u: 1.9, p: 0, v: 0, y: 0, speed: 5, length: 4.9 }] };
  const me = { u: 0, v: 0.5, y: 0 };
  assert.ok(resolveContact(t, me).side && me.u < 0 && me.v === 0.5);
  const rear = { u: 1.9, v: -4.5, y: 0 };
  assert.ok(!resolveContact(t, rear).side && rear.v < -4.5);
  assert.equal(resolveContact(t, { u: -0.2, v: 0, y: 0 }), null); // 2.1 m apart is a clean pass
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
    assert.ok(Math.abs(fast.latAccel) <= 26 && fast.indicator === s); // tyres plus downforce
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

test('free steering: holds any position across the road, no lane snapping', () => {
  const city = createCity('neon');
  for (const x of [-10, -5.3, 0.2, 3.5, 10]) {
    const car = Object.assign(createCar(), { x, v: 30 });
    for (let i = 0; i < 600; i++) stepCar(car, { throttle: 0.3 }, 1 / 120, true, city);
    assert.ok(Math.abs(car.x - x) < 0.05, `${x} -> ${car.x}`);
  }
  const car = Object.assign(createCar(), { v: 30 });
  for (let i = 0; i < 480; i++) stepCar(car, { throttle: 0.4, steer: 1 }, 1 / 120, true, city);
  assert.ok(car.x > 9 && car.x <= 10.3);
});

test('two cars in neighbouring lanes make room to be passed between', () => {
  const player = { u: 0, v: -100, speed: 40 }, t = createTraffic(createCity('neon'), 0, 1, player);
  const make = (lane) => ({ kind: 'sedan', length: 4.9, lane, u: (lane - 2.5) * 3.5, p: 0, v: 0, y: 0, du: 0, dv: 1, v0: 20, speed: 20, a: 0, cooldown: 99, wheelAngle: 0 });
  t.cars.push(make(2), make(3));
  let touched = 0;
  for (let i = 0; i < 960; i++) {
    player.v += 40 / 120;
    stepTraffic(t, player, 1 / 120);
    const me = { u: player.u, v: player.v, y: 0 };
    if (resolveContact(t, me)) touched++;
  }
  assert.equal(touched, 0);
  assert.ok(player.v > t.cars[0].p + 10);
});

test('traffic steers like a car: wheels first, smooth path, settles, heavy is slower', () => {
  const times = {};
  for (const kind of Object.keys(HANDLING)) for (const speed of [10, 30]) for (const dir of [-1, 1]) {
    const c = { kind, u: 0, p: 0, wheelAngle: 0, a: 0 }, dt = 1 / 60;
    let lateral = 0, jerk = 0, over = 0, reached = 0;
    for (let i = 0; i < 1200; i++) {
      const before = c.u;
      drive(c, dir * 3.5, speed * dt, dt);
      const side = (c.u - before) / dt;
      jerk = Math.max(jerk, Math.abs(side - lateral) / dt); lateral = side;
      over = Math.max(over, c.u * dir - 3.5);
      if (!reached && c.u * dir > 3.2) reached = i * dt;
      assert.ok(Math.abs(c.heading) < 0.25 && Math.abs(c.roll) < 0.05);
      if (i === 2) assert.ok(c.steer * dir > 0 && Math.abs(c.u) < 0.01); // front wheels move before the body does
    }
    assert.ok(reached && over < 0.35 && jerk < 6, `${kind} ${speed}: reached ${reached}, over ${over}, jerk ${jerk}`);
    assert.ok(Math.abs(c.u - dir * 3.5) < 0.05 && Math.abs(c.steer) < 0.002 && Math.abs(c.roll) < 0.002);
    times[kind + speed] = reached;
  }
  assert.ok(times.bus10 > times.sports10);
});
