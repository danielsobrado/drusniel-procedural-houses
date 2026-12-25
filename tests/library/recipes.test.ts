import { describe, expect, test } from 'vitest';
import { HOUSE_PRESETS, createHouseRecipe } from '../../src/library/presets';
import {
  generateHouse, normalizeHouseRecipe, parseHouseRecipe, serializeHouseRecipe, withHouseMaterial
} from '../../src/library/index';

describe('recipes', () => {
  test('survive being written and read', () => {
    for (const id of ['house-cottage', 'tower', 'frostgard-house-cottage']) {
      const recipe = createHouseRecipe(id, { seed: 9 });
      expect(parseHouseRecipe(serializeHouseRecipe(recipe))).toEqual(recipe);
    }
  });

  test('take the proportions of their design when none are given', () => {
    expect(normalizeHouseRecipe({ archetype: 'house', variant: 'townhouse' }).height).toBe(10);
    expect(normalizeHouseRecipe({ archetype: 'house', variant: 'townhouse', height: 7 }).height).toBe(7);
  });

  test('refuse what is not theirs', () => {
    expect(() => parseHouseRecipe('{"format":"stone"}')).toThrow('not a house recipe');
    expect(() => normalizeHouseRecipe({ width: 900 })).toThrow('Width');
    expect(() => createHouseRecipe('nowhere')).toThrow('Unknown house preset');
  });

  test('paint the walls of any house', () => {
    for (const id of ['house-cottage', 'frostgard-house-cottage']) {
      const recipe = withHouseMaterial(createHouseRecipe(id, { materialAreaOverrides: {} }), 'walls', 'ochre-plaster');
      expect(generateHouse(recipe).parts.some(({ slot, preset }) => slot === 'mortar' && preset === 'ochre-plaster')).toBe(true);
    }
  });
});

test('every preset has a name of its own and a valid recipe', () => {
  expect(new Set(HOUSE_PRESETS.map(({ id }) => id)).size).toBe(HOUSE_PRESETS.length);
  expect(HOUSE_PRESETS.length).toBeGreaterThan(400);
  for (const { id } of HOUSE_PRESETS) expect(() => createHouseRecipe(id)).not.toThrow();
});
