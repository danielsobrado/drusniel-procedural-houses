import { expect, test } from 'vitest';
import { addExtension, editHouse, generateHouse, NO_EDITS } from '../../src/library/index';
import { createHouseRecipe, HOUSE_PRESETS } from '../../src/library/presets';
import { rainsIn } from '../library/roofed';
import { roomsReached } from '../library/walkable';

const SHARES = 8;

/** One eighth of all designs, each with a wing and a lean-to where it has room for them. */
export function extendShare(share: number): void {
  test(`every house takes a wing and a lean-to, share ${share + 1} of ${SHARES}`, () => {
    const wrong: string[] = [];
    let built = 0;
    for (const [index, { id }] of HOUSE_PRESETS.entries()) {
      if (index % SHARES !== share) continue;
      const recipe = createHouseRecipe(id);
      const wing = addExtension(recipe, NO_EDITS, 'wing');
      const { edits } = addExtension(recipe, wing.edits, 'lean-to');
      if (edits.extensions.length === 0) {
        if (!wing.conflict) wrong.push(`${id}: refused without a reason`);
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
