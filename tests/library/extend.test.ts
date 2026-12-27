import { expect, test } from 'vitest';
import {
  addExtension, editableParts, editHouse, isEdited, NO_EDITS, normalizeHouseEdits, normalizeHouseRecipe, parseHouseRecipe, removeExtension, serializeHouseRecipe,
  type HouseEdits, type HouseRecipe, type HouseSide
} from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

const COTTAGES = ['house-cottage', 'zuraldi-house-cottage'] as const;
const designed = (id: string): HouseRecipe => normalizeHouseRecipe({ ...createHouseRecipe(id), seed: 7 });

test('a house without edits is the recipe it was', () => {
  for (const id of COTTAGES) {
    const recipe = designed(id);
    expect(editHouse(recipe, NO_EDITS)).toBe(recipe);
    expect('edits' in recipe).toBe(false);
    const added = addExtension(recipe, NO_EDITS, 'wing');
    expect(editHouse(recipe, removeExtension(added.edits, added.id as string))).toBe(recipe);
  }
});

test('a house that was built on is written to a file and read back the same', () => {
  const recipe = designed('house-cottage');
  const { edits } = addExtension(recipe, NO_EDITS, 'lean-to');
  const house = editHouse(recipe, edits);
  expect(parseHouseRecipe(serializeHouseRecipe(house))).toEqual(house);
});

test('an extension gives way to a narrower house and gets its size back with it', () => {
  const recipe = designed('zuraldi-house-cottage');
  const { edits } = addExtension(recipe, NO_EDITS, 'wing', 'back');
  const wide: HouseEdits = { ...edits, extensions: edits.extensions.map((entry) => ({ ...entry, width: 7 })) };
  const widthOf = (stretch: number): number => (editHouse(recipe, { ...wide, stretches: { cottage: { right: stretch } } }).composition.primitives as readonly { id: string; footprint: { width: number } }[]).find(({ id }) => id === 'wing-1')!.footprint.width;
  expect(widthOf(-1.6)).toBeLessThan(widthOf(0) - 0.5);
  expect(widthOf(0)).toBeCloseTo(widthOf(2), 5);
});

test('there is room for only so much, and the reason is said', () => {
  const recipe = designed('house-cottage');
  let edits = NO_EDITS;
  let refused: string | null = null;
  for (let count = 0; count < 20 && !refused; count += 1) {
    const tried = addExtension(recipe, edits, count % 2 ? 'lean-to' : 'wing');
    if (tried.id) edits = tried.edits;
    else refused = tried.conflict;
  }
  expect(isEdited(edits)).toBe(true);
  expect(refused).toMatch(/\w+ \w+/u);
});

test('a building that takes nothing says why', () => {
  expect(editableParts(normalizeHouseRecipe({ archetype: 'gatehouse' }), NO_EDITS)).toEqual({ parts: [], reason: 'It has no room inside to add to.' });
  expect(editableParts(designed('castle-keep'), NO_EDITS).reason).toContain('no room inside');
});

test('edits from elsewhere are checked by name', () => {
  const wing = { id: 'wing-1', kind: 'wing', host: 'cottage', side: 'back', at: 0, width: 3, depth: 3, rise: 1 } as const;
  expect(normalizeHouseEdits({ extensions: [wing] }).extensions[0]).toMatchObject({ storeys: 1, height: 2 });
  expect(() => normalizeHouseEdits({ extensions: [{ ...wing, side: 'top' as HouseSide }] })).toThrow(/side/u);
  expect(() => normalizeHouseEdits({ extensions: [{ ...wing, width: Number.NaN }] })).toThrow(/width/u);
  expect(() => normalizeHouseEdits({ extensions: [wing, wing] })).toThrow(/same id/u);
});
