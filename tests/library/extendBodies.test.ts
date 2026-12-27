import { expect, test } from 'vitest';
import { addExtension, editableParts, editHouse, NO_EDITS, sketchHouse } from '../../src/library/index';
import { hostsOf } from '../../src/library/extend/hosts';
import { builtOn, designed } from './builtOn';

/** Buildings in one piece and houses on a plinth: what is added has a room and a door of its own. */
test.each([['house-barn', 'left'], ['house-deck-tavern', 'back'], ['tower', 'back'], ['square-tower', 'right'], ['manor', 'back']] as const)('%s takes a wing with a room of its own', (id, side) => {
  for (const width of [2.4, 4.3]) {
    const { rooms, before, shut, wet } = builtOn(id, 'wing', side, width);
    expect(wet).toEqual([]);
    expect([rooms, shut]).toEqual([before + 1, 0]);
  }
}, 60_000);

test('a tower keeps its extensions in its recipe, and is sketched with them', () => {
  const recipe = designed('tower');
  const { edits } = addExtension(recipe, NO_EDITS, 'wing', 'back');
  const house = editHouse(recipe, edits);
  expect(house.edits?.extensions).toHaveLength(1);
  expect(sketchHouse(recipe)).toBeNull();
  expect(sketchHouse(house)!.bounds.min[2]).toBeLessThan(-recipe.width / 2 - 2);
  expect(editableParts(recipe, edits).parts.map(({ kind }) => kind)).toEqual(['wing']);
});

test('walls that cannot be pulled have no grips, and still take a wing', () => {
  const { parts, reason } = editableParts(designed('elenoria-house-round'), NO_EDITS);
  expect(reason).toBeNull();
  expect(parts.filter(({ grips }) => grips.length === 0).length).toBeGreaterThan(0);
});

test('a round wall is only built against where it faces that way', () => {
  const host = hostsOf(designed('wyrmreach-house-round')).hosts[0]!;
  expect(host.reach('back')).toBeLessThan(host.width / 2 - 0.3);
  expect(host.setBack('back', -0.5, 0.5, 2)).toBeLessThan(host.setBack('back', -1.5, 1.5, 2));
});
