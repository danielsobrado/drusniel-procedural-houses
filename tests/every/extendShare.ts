import { expect, test } from 'vitest';
import { addExtension, editHouse, generateHouse, NO_EDITS, raiseExtension, standOnPosts, type HouseRecipe } from '../../src/library/index';
import { createHouseRecipe, HOUSE_PRESETS } from '../../src/library/presets';
import { rainsIn } from '../library/roofed';
import { roomsReached } from '../library/walkable';

const SHARES = 12;

/** One twelfth of all designs, each with a wing and a lean-to where it has room for them. */
export function extendShare(share: number): void {
  shareOf(share, 'takes a wing and a lean-to', (recipe) => {
    const wing = addExtension(recipe, NO_EDITS, 'wing');
    return { ...addExtension(recipe, wing.edits, 'lean-to'), first: wing.conflict };
  });
}

/** The same houses with a porch before the door, and a wing with its rooms over a passage. */
export function postsShare(share: number): void {
  shareOf(share, 'takes a porch and a wing on posts', (recipe) => {
    const porch = addExtension(recipe, NO_EDITS, 'wing', undefined, undefined, true);
    let wing = addExtension(recipe, porch.edits, 'wing');
    if (wing.id) wing = raiseExtension(recipe, wing.edits, wing.id);
    if (wing.id) wing = standOnPosts(recipe, wing.edits, wing.id);
    return { ...wing, first: porch.conflict };
  });
}

type Built = ReturnType<typeof addExtension> & { readonly first: string | null };

function shareOf(share: number, name: string, build: (recipe: HouseRecipe) => Built): void {
  test(`every house ${name}, share ${share + 1} of ${SHARES}`, () => {
    const wrong: string[] = [];
    let built = 0;
    for (const [index, { id }] of HOUSE_PRESETS.entries()) {
      if (index % SHARES !== share) continue;
      const recipe = createHouseRecipe(id);
      const { edits, first } = build(recipe);
      if (edits.extensions.length === 0) {
        if (!first) wrong.push(`${id}: refused without a reason`);
        continue;
      }
      built += 1;
      const mesh = generateHouse(editHouse(recipe, edits), { interior: true });
      wrong.push(...rainsIn(recipe, edits, mesh).map((spot) => `${id}: ${spot}`));
      const rooms = roomsReached(mesh);
      if (rooms.includes(false)) wrong.push(`${id}: ${rooms.filter(Boolean).length} of ${rooms.length} rooms`);
    }
    expect(wrong).toEqual([]);
    expect(built).toBeGreaterThan(3);
  }, 900_000);
}
