import { describe, expect, it } from 'vitest';
import * as houses from '../../src/library/index';
import * as kernel from '../../src/library/kernel';
import * as walls from '../../src/library/walls/index';
import * as rules from '../../src/kernel/architecture/OpeningRules.generated.js';
import * as random from '../../src/kernel/workshop/ProceduralRandom.js';
import * as projection from '../../src/kernel/workshop/WorkshopProjectedUv.js';

describe('what an app with its own cache and pieces needs', () => {
  it('keys a house by the generators, the level and the recipe', () => {
    const recipe = houses.serializeHouseRecipe(houses.normalizeHouseRecipe({ archetype: 'tower', seed: 4 }));
    const key = houses.houseKey(recipe, 'near', false, false);
    expect(key).toContain(recipe);
    expect(key.startsWith(`${houses.GENERATOR_VERSION}|`)).toBe(true);
    expect(houses.houseKey(recipe, 'far', false, false)).not.toBe(key);
    expect(houses.houseKey(recipe, 'near', true, false)).not.toBe(key);
  });

  it('names the state of the walls apart from the houses', () => {
    for (const version of [houses.GENERATOR_VERSION, walls.WALL_GENERATOR_VERSION]) expect(version).toMatch(/^[0-9a-f]{16}$/);
    expect(walls.WALL_GENERATOR_VERSION).not.toBe(houses.GENERATOR_VERSION);
  });

  it('shares the very rules and functions that the houses use', () => {
    expect(kernel.OPENING_RULES).toBe(rules.OPENING_RULES);
    expect(kernel.OPENING_RULES_KEY).toBe(rules.OPENING_RULES_KEY);
    expect(kernel.createRandom).toBe(random.createRandom);
    expect(kernel.mixSeed).toBe(random.mixSeed);
    expect(kernel.projectedUvAt).toBe(projection.projectedUvAt);
    expect(kernel.WORKSHOP_UV_DENSITY).toBe(projection.WORKSHOP_UV_DENSITY);
  });

  it('lays the rows of the land under a wall towards +z', () => {
    const wall = walls.drawWall([{ x: 0, z: 0 }, { x: 8, z: 0 }], { id: 'a' });
    if (!wall) throw new Error('No wall was drawn.');
    const spacing = 2;
    const ground = walls.sampleWallGround(wall, (x, z) => x + 100 * z, spacing);
    const at = (column: number, row: number) => ground.values[row * ground.width + column];
    expect(at(0, 0)).toBe(ground.minX * spacing + 100 * ground.minZ * spacing);
    expect(at(0, 1)).toBe(ground.minX * spacing + 100 * (ground.minZ + 1) * spacing);
  });
});
