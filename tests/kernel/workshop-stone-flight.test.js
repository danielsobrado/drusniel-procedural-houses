import assert from 'node:assert/strict';
import { test } from 'vitest';

import { buildStairs } from '../../src/kernel/workshop/village/HouseDetails.js';

/** A kit that only writes down which stones a flight lays. */
function flight(steps, landing) {
  const stones = [];
  const kit = { nextSeed: 3, solids: [], lane: (_, build) => build(), stone: (params) => stones.push(params) };
  buildStairs(kit, [0, 0, steps * 0.27], [0, steps * 0.2, 0], { steps, landing });
  return stones.map(({ position: [, y, z], height, depth }) => ({ y0: y - height / 2, y1: y + height / 2, z0: z - depth / 2, z1: z + depth / 2, height }));
}

test('a stone flight is coursed stones under its treads: solid, nowhere above a tread, and no slab taller than a course', () => {
  for (const [steps, landing] of [[2, 0], [3, 0], [13, 1.15], [14, 1.15], [14, 0]]) {
    const stones = flight(steps, landing);
    for (let along = 0.05; along < steps * 0.27 + landing - 0.01; along += 0.09) {
      const step = Math.min(steps, Math.floor(along / 0.27) + 1), z = steps * 0.27 - along;
      if (Math.abs(along / 0.27 - Math.round(along / 0.27)) < 0.05) continue; // a tread's nose laps over the one below
      const here = stones.filter(({ z0, z1 }) => z > z0 && z < z1);
      assert.ok(Math.abs(Math.max(...here.map(({ y1 }) => y1)) - step * 0.2) < 1e-6, `top of step ${step} of ${steps}`);
      for (let y = -0.2; y < step * 0.2; y += 0.07) assert.ok(here.some(({ y0, y1 }) => y >= y0 - 1e-6 && y <= y1 + 1e-6), `a hole at ${along.toFixed(2)}, ${y.toFixed(2)} of ${steps}`);
    }
    for (const { height } of stones) assert.ok(height <= 2 * 0.2 + 0.25 + 1e-6, `a slab ${height} m tall`);
  }
});
