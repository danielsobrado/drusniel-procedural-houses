import { test } from 'vitest';
import assert from 'node:assert/strict';
import { beveledBox, quarterTurnUv } from '../../src/kernel/workshop/ProceduralWorkshopGeometry.js';
import { beamBetween } from '../../src/kernel/workshop/village/HouseFacade.js';
import { HouseKit } from '../../src/kernel/workshop/village/HouseKit.js';

const spread = (geometry, axis) => {
  const { array } = geometry.getAttribute('uv');
  const values = Array.from({ length: array.length / 2 }, (_, index) => array[index * 2 + axis]);
  return Math.max(...values) - Math.min(...values);
};
const inHouse = (slot, geometry) => new HouseKit({ seed: 1 }, { wood: [], stone: [] }).add(slot, geometry);

test('the grain of house timber runs along beams and up posts', () => {
  const beam = inHouse('wood', beveledBox({ width: 4, height: 0.2, depth: 0.2 }));
  const post = inHouse('wood', quarterTurnUv(beveledBox({ width: 0.2, height: 4, depth: 0.2 })));
  for (const [name, member] of Object.entries({ beam, post })) {
    assert.ok(spread(member, 1) > 5 * spread(member, 0), `${name} is grained across its length`);
  }
});

test('the grain follows a beam at every slope', () => {
  for (const degrees of [0, 30, 42, 60, 90]) {
    const angle = degrees * Math.PI / 180;
    const brace = inHouse('wood', beamBetween([0, 0, 0], [4 * Math.cos(angle), 4 * Math.sin(angle), 0], 0.2));
    assert.ok(spread(brace, 1) > 5 * spread(brace, 0), `a beam at ${degrees} degrees is grained across its length`);
  }
});

test('only wood is turned', () => {
  const block = inHouse('stone', beveledBox({ width: 4, height: 0.2, depth: 0.2 }));
  assert.ok(spread(block, 0) > 5 * spread(block, 1));
});
