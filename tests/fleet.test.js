import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, carMesh, alloyWheel, pickLod } from '../js/fleet.js';

test('every vehicle type: four shrinking LODs, sane bounds, distinct shapes', () => {
  const shapes = new Set();
  for (const [name, T] of Object.entries(TYPES)) {
    const meshes = [0, 1, 2, 3].map((l) => carMesh(T, l)), n = meshes.map((m) => m.count);
    assert.ok(n[0] > n[1] && n[1] > n[2] && n[2] > n[3], `${name}: ${n}`);
    for (const m of meshes) for (let i = 0; i < m.data.length; i += 12) {
      const [x, y, z] = m.data.slice(i, i + 3);
      assert.ok(Math.abs(x) < T.width / 2 + 0.25 && y > 0.1 && y < T.roof + 0.15 && Math.abs(z) < T.length / 2 + 0.1, `${name} ${x} ${y} ${z}`);
    }
    assert.ok(alloyWheel(T.wheelR, T.rim, 1).count > alloyWheel(T.wheelR, T.rim, 2).count);
    shapes.add(n.join() + T.length);
  }
  assert.equal(shapes.size, 7);
});

test('LOD selection has hysteresis', () => {
  assert.equal(pickLod(1, 85), 1); assert.equal(pickLod(1, 90), 2); assert.equal(pickLod(2, 75), 2);
  assert.equal(pickLod(2, 60), 1); assert.equal(pickLod(1, 500), 3); assert.equal(pickLod(3, 0), 1);
});
