import { expect, test } from 'vitest';
import { generateHouseLevels } from '../../src/library/generateHouse';
import { createHouseRecipe } from '../../src/library/presets';

test('distant inns retain glazing with independent buffers when requested far first', () => {
  const recipe = createHouseRecipe('frostgard-inn-tavern', {seed: 7});
  const [far, middle] = generateHouseLevels(recipe, ['far', 'middle']);
  const glass = far!.parts.find(part => part.slot === 'recess')!;
  const closer = middle!.parts.find(part => part.slot === 'recess')!;
  expect(glass.indices.length).toBeGreaterThan(0);
  expect(glass.positions).toEqual(closer.positions);
  expect(glass.positions.buffer).not.toBe(closer.positions.buffer);
  expect(far!.stats.triangles).toBeLessThan(middle!.stats.triangles);
  expect(far!.stats.triangles).toBeLessThan(75000);
  expect(middle!.stats.bytes).toBeLessThan(6000000);
});
