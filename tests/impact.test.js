import test from 'node:test';
import assert from 'node:assert/strict';
import { createImpact } from '../js/impact.js';

test('a harder crash throws more, damages more, and everything settles', () => {
  const soft = createImpact(() => 0.5), hard = createImpact(() => 0.5), car = { x: 0, z: 0, heading: 0 };
  soft.burst([0, 1, 0], [0, -10], 4);
  hard.burst([0, 1, 0], [0, -50], 45);
  assert.ok(hard.count > soft.count * 2 && hard.damage > soft.damage && hard.flash > soft.flash);
  assert.equal(hard.instances([0, 0]).solid.length % 20, 0);
  for (let i = 0; i < 600; i++) hard.step(1 / 60, car);
  assert.ok(hard.flash < 0.01 && Math.abs(hard.offset()[0]) < 0.01);
  hard.reset();
  assert.equal(hard.damage + hard.count, 0);
});
