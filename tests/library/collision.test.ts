import { expect, test } from 'vitest';
import { createHouseWallSegments, pushOutOfWalls } from '../../src/library/collision';
import { generateHouse } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

test('walls keep a walker out', () => {
  const mesh = generateHouse(createHouseRecipe('house-barn'), { level: 'middle' });
  const walls = createHouseWallSegments(mesh);
  expect(walls.length).toBeGreaterThan(16);
  const [x, z] = [(walls[0]! + walls[2]!) / 2, (walls[1]! + walls[3]!) / 2 + 0.05];
  const [px, pz] = pushOutOfWalls(walls, x, z, 0.35);
  expect(Math.hypot(px - x, pz - z)).toBeGreaterThan(0.1);
  expect(pushOutOfWalls(walls, 80, 80, 0.35)).toEqual([80, 80]);
});
