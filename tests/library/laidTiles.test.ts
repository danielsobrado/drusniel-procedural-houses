import { expect, test } from 'vitest';
import { HOUSE_LIMITS } from '../../src/library/HouseRecipe';
import { generateHouse } from '../../src/library/generateHouse';
import { createHouseRecipe } from '../../src/library/presets';
import { hasLaidTiles } from '../../src/kernel/workshop/ProceduralWorkshopMaterials.js';

test('the largest house that can be asked for still builds with its roofs in single tiles', () => {
  const [width, depth, height] = [HOUSE_LIMITS.width[1], HOUSE_LIMITS.depth[1], HOUSE_LIMITS.height[1]];
  for (const design of ['house-cottage', 'house-generated', 'house-chapel']) {
    const recipe = createHouseRecipe(design, { width, depth, height });
    expect(hasLaidTiles(recipe)).toBe(true);
    expect(generateHouse(recipe).parts.length).toBeGreaterThan(0);
  }
});
