import { expect, test } from 'vitest';
import { HOUSE_RESHAPE_LIMITS, generateHouse, reshapeHouse, type HouseReshape } from '../../src/library/index';
import { HOUSE_PRESETS, createHouseRecipe } from '../../src/library/presets';

const corner = (index: 0 | 1): HouseReshape =>
  Object.fromEntries(Object.entries(HOUSE_RESHAPE_LIMITS).map(([name, limits]) => [name, limits[index]])) as unknown as HouseReshape;

test.each(['lumeshire-house-cottage', 'craft-smithy', 'grukmar-orc-house-round'])('%s builds at both ends of every slider', (id) => {
  const recipe = createHouseRecipe(id);
  const low = generateHouse(reshapeHouse(recipe, corner(0)), { level: 'far' });
  const high = generateHouse(reshapeHouse(recipe, corner(1)), { level: 'far' });
  expect(high.bounds.max[1]).toBeGreaterThan(low.bounds.max[1]);
});

test('one archetype has no volumes to reshape', () => {
  const recipe = createHouseRecipe('house-cottage');
  expect(reshapeHouse(recipe, { roofRise: 1.4 })).toBe(recipe);
});

test('every free-form design takes every slider to its ends', () => {
  for (const { id, kind } of HOUSE_PRESETS) {
    if (kind !== 'composition') continue;
    const recipe = createHouseRecipe(id);
    for (const end of [0, 1] as const) expect(() => reshapeHouse(recipe, corner(end)), id).not.toThrow();
  }
});
