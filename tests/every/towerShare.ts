import { expect, test } from 'vitest';
import { editableParts, editHouse, generateHouse, NO_EDITS, type HouseEdits } from '../../src/library/index';
import { createHouseRecipe, HOUSE_PRESETS } from '../../src/library/presets';
import { volumesOf } from '../../src/library/extend/hosts';

const SHARES = 4;
const MINUTES = 60_000;

/** A share of the designs: each of its towers made wider, higher, steeper and moved at once, and built. */
export function towerShare(share: number): void {
  test(`towers of share ${share} are built as they were pulled`, () => {
    let towers = 0;
    for (const [index, { id }] of HOUSE_PRESETS.entries()) {
      if (index % SHARES !== share) continue;
      const recipe = createHouseRecipe(id);
      for (const { id: part } of editableParts(recipe, NO_EDITS).parts.filter(({ rings }) => rings)) {
        towers += 1;
        const now = (edits: HouseEdits) => editableParts(recipe, edits).parts.find((entry) => entry.id === part)!;
        let edits = NO_EDITS;
        for (const measure of ['width', 'height', 'ridge'] as const) {
          const grip = now(edits).grips.find((entry) => entry.measure === measure);
          if (grip) edits = grip.pull(grip.value + 0.7).edits;
        }
        edits = now(edits).move?.pull([-0.9, -0.6], true).edits ?? edits;
        const made = editHouse(recipe, edits);
        const { parts, bounds } = generateHouse(made);
        expect(parts.length, `${id} ${part}`).toBeGreaterThan(0);
        expect([...bounds.min, ...bounds.max].every(Number.isFinite), `${id} ${part}`).toBe(true);
        for (const { positions } of parts) expect(positions.every(Number.isFinite), `${id} ${part}`).toBe(true);
        // Every door is still there.
        const doors = (all: ReturnType<typeof volumesOf>) => all.flatMap(({ id: owner, openings = [] }) => openings.filter(({ role }) => role === 'door' || role === 'arch').map((door) => `${owner}/${door.id}`));
        expect(doors(volumesOf(made)), `${id} ${part}`).toEqual(doors(volumesOf(recipe)));
      }
    }
    expect(towers).toBeGreaterThan(0);
  }, 10 * MINUTES);
}
