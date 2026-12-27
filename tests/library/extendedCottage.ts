import { expect, test } from 'vitest';
import { addExtension, editHouse, generateHouse, NO_EDITS, normalizeHouseRecipe, type HouseMesh, type HouseSide } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { rainsIn } from './roofed';
import { roomsReached } from './walkable';

/** Every region with what it is made of and where it stands. */
function regions({ parts }: HouseMesh): Map<string, string> {
  const hashes = new Map<string, number>();
  for (const { region, positions, colors, preset } of parts) {
    let hash = hashes.get(region?.id ?? preset ?? '') ?? 0;
    const add = (value: number): void => { hash = (Math.imul(hash, 31) + value) | 0; };
    positions.forEach((value) => add(Math.round(value * 500)));
    colors?.forEach((value) => add(Math.round(value * 20)));
    hashes.set(region?.id ?? preset ?? '', hash);
  }
  return new Map([...hashes].map(([id, hash]) => [id, String(hash)]));
}

/** What holds for a cottage with something built on to it. A file for each cottage, so that they run side by side. */
export function extendedCottage(id: 'house-cottage' | 'zuraldi-house-cottage'): void {
  const recipe = normalizeHouseRecipe({ ...createHouseRecipe(id), seed: 7 });

  test.each(['back', 'left', 'right', 'front'] as const)(`${id}: a wing and a lean-to at the %s keep the rain out and can be walked into`, (side: HouseSide) => {
    let built = 0;
    for (const kind of ['wing', 'lean-to'] as const) {
      const { edits, id: name, conflict } = addExtension(recipe, NO_EDITS, kind, side);
      if (!name) {
        expect(conflict).toMatch(/\w+/u);
        continue;
      }
      built += 1;
      const mesh = generateHouse(editHouse(recipe, edits), { interior: true });
      expect(rainsIn(recipe, edits, mesh)).toEqual([]);
      const rooms = roomsReached(mesh);
      expect(rooms.length).toBeGreaterThan(0);
      expect(rooms).not.toContain(false);
    }
    if (side === 'back') expect(built).toBe(2);
  }, 60_000);

  test(`${id}: what an extension does not touch stays as it was, to the last corner`, () => {
    const { edits } = addExtension(recipe, NO_EDITS, 'wing', 'back');
    const [was, now] = [regions(generateHouse(recipe, { components: true })), regions(generateHouse(editHouse(recipe, edits), { components: true }))];
    const changed = [...was].filter(([region, hash]) => now.get(region) !== hash).map(([region]) => region);
    expect(was.size - changed.length).toBeGreaterThan(was.size * 0.5);
    // Only the wall it stands at and the roof it joins.
    for (const region of changed) expect(region).toMatch(id === 'house-cottage' ? /back|structure-main|roof|upper/u : /cottage/u);
  }, 30_000);
}
