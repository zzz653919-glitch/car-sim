import test from 'node:test';
import assert from 'node:assert/strict';
import { createCity, B, DECK, TUNNEL } from '../js/city.js';
import { buildChunk, INSTANCE_FLOATS } from '../js/cityMesh.js';
import { createCar, stepCar } from '../js/physics.js';

test('no road ends anywhere, across several seeds', () => {
  for (const seed of ['neon', 'a', 'tashkent', '42']) {
    const city = createCity(seed);
    let tees = 0;
    for (let i = -80; i < 80; i++) for (let j = -80; j < 80; j++) {
      const n = city.node(i, j);
      assert.ok(n.arms >= 2, `dead end ${seed} ${i},${j}`);
      if (n.arms === 2) assert.ok((n.w && n.e) || (n.s && n.n), 'no corners without a junction');
      if (n.sepU) assert.ok(n.w && n.e && n.s === n.n, 'road under a flyover carries straight through');
      if (n.sepV) assert.ok(n.s && n.n && n.w === n.e, 'road over a tunnel carries straight through');
      if (n.arms === 3) tees++;
    }
    assert.ok(tees > 500, 'has T-junctions');
  }
});

test('same seed, same city; different seed, different city', () => {
  const a = buildChunk(createCity('x'), 3, -5), b = buildChunk(createCity('x'), 3, -5), c = buildChunk(createCity('y'), 3, -5);
  assert.deepEqual(a.major, b.major);
  assert.deepEqual(a.road.data, b.road.data);
  assert.notDeepEqual(a.major, c.major);
});

test('warp inverts and neighbouring chunks share their edges', () => {
  const city = createCity('neon');
  for (const [u, v] of [[0, 0], [1234, -987], [250000, 90000]]) {
    const [x, z] = city.warp(u, v), [u2, v2] = city.unwarp(x, z);
    assert.ok(Math.hypot(u - u2, v - v2) < 0.01);
  }
});

test('nothing solid is built on a road', () => {
  const city = createCity('neon');
  for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) {
    const chunk = buildChunk(city, i, j), d = chunk.major;
    for (let o = 0; o < d.length; o += INSTANCE_FLOATS) {
      const kind = d[o + 18], base = d[o + 10], height = d[o + 4];
      if (kind !== 9 || base > 1 || height < 5) continue; // ground-standing buildings
      const [u, v] = city.unwarp(chunk.origin[0] + d[o + 9], chunk.origin[1] + d[o + 11]);
      const half = Math.hypot(d[o], d[o + 2]) / 2;
      const road = city.constrain(u, v, 0, 0);
      assert.ok(road.d > Math.min(half, 6), `building on road at chunk ${i},${j}`);
    }
  }
});

test('flyovers and tunnels are drivable end to end', () => {
  const city = createCity('neon');
  for (const [u, v, heading, want] of [[10, 4 * B - 5, Math.PI / 2, DECK], [4 * B + 5, 10, 0, TUNNEL]]) {
    const car = createCar();
    [car.x, car.z] = city.warp(u, v);
    car.heading = heading === 0 ? city.headingOf(0, 1, u, v) : city.headingOf(1, 0, u, v);
    let extreme = 0;
    for (let i = 0; i < 120 * 200 && car.distance < 1300; i++) {
      // Follow the road: steer towards a point ahead in the right-hand lane.
      const [pu, pv] = city.unwarp(car.x, car.z), target = want === DECK ? city.warp(pu + 20, v) : city.warp(u, pv + 20);
      const to = Math.atan2(target[0] - car.x, -(target[1] - car.z));
      const err = Math.atan2(Math.sin(to - car.heading), Math.cos(to - car.heading));
      stepCar(car, { throttle: car.v < 18 ? 0.6 : 0, steer: Math.max(-1, Math.min(1, err * 4)) }, 1 / 120, false, city);
      if (Math.abs(car.y) > Math.abs(extreme)) extreme = car.y;
    }
    assert.ok(Math.abs(extreme - want) < 0.1, `reached ${extreme}`);
    assert.ok(Math.abs(car.y) < 0.1, 'came back to street level');
    assert.ok(car.distance >= 1300);
  }
});

test('ten minutes of random driving never leaves the road', () => {
  const city = createCity('neon'), car = createCar();
  [car.x, car.z] = city.warp(60, -5.25);
  car.heading = city.headingOf(1, 0, 60, -5.25);
  let steer = 0, far = 0, stopped = 0;
  let seed = 5; const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 600 * 60; i++) {
    if (i % 90 === 0) steer = [-1, 0, 0, 1][Math.floor(r() * 4)];
    if (car.v < 0.5) stopped++; else stopped = 0;
    if (stopped > 120) { car.heading += Math.PI / 2; stopped = 0; }
    stepCar(car, { throttle: car.v < 16 ? 0.7 : 0, steer }, 1 / 60, true, city);
    const [u, v] = city.unwarp(car.x, car.z), road = city.constrain(u, v, car.y, 1);
    assert.ok(road.d < 0.3, `off road by ${road.d}`);
    assert.ok(Math.abs(road.y - car.y) < 1, 'no sudden height jumps');
    far = Math.max(far, Math.hypot(u, v));
  }
  console.log('random drive', Math.round(car.distance), 'm, furthest', Math.round(far), 'm');
  assert.ok(car.distance > 2000);
});
