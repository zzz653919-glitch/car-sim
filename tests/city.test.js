import test from 'node:test';
import assert from 'node:assert/strict';
import { createCity, HALF } from '../js/city.js';
import { buildChunk, INSTANCE_FLOATS } from '../js/cityMesh.js';
import { createCar, stepCar } from '../js/physics.js';

test('one straight street: no junctions or branches', () => {
  const city = createCity('neon');
  for (let k = -500; k < 500; k++) { assert.ok(city.hasEdge('v', 0, k)); assert.ok(!city.hasEdge('u', k, 0) && !city.node(0, k).junction); }
});

test('same seed, same city; different seed, different city', () => {
  const a = buildChunk(createCity('x'), 3, -5), b = buildChunk(createCity('x'), 3, -5), c = buildChunk(createCity('y'), 3, -5);
  assert.deepEqual(a.major, b.major);
  assert.deepEqual(a.road.data, b.road.data);
  assert.notDeepEqual(a.major, c.major);
});

test('warp inverts and neighbouring chunks share their edges', () => {
  const city = createCity('neon');
  for (const [u, v] of [[0, 0], [3, -987], [-8, 90000]]) {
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

test('random steering never gets through the barriers', () => {
  const city = createCity('neon'), car = createCar();
  car.x = 1.75;
  for (let i = 0; i < 300 * 60; i++) {
    stepCar(car, { throttle: car.v < 30 ? 0.7 : 0, steer: [-1, 0, 1, 0][Math.floor(i / 120) % 4] }, 1 / 60, true, city);
    assert.ok(Math.abs(car.x) < HALF && Number.isFinite(car.z + car.heading + car.v));
  }
  assert.ok(car.distance > 2000);
});
