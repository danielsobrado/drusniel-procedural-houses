import { expect, test } from 'vitest';
import { generateHouse, type HouseSite } from '../../src/library/index';
import { createHouseRecipe, HOUSE_PRESETS } from '../../src/library/presets';
import { roomsReached } from '../library/walkable';

const SHARES = 8;
/** The places that change a house most: thick walls and high feet, flat roofs, stilts, stone for boards. */
const HARSH: readonly HouseSite[] = [{ biome: 'glacier', height: 2500 }, { biome: 'hotDesert', sea: 0.2 }, { biome: 'wetland' }];
const LIVED_IN = /^(?:lumeshire|stonehold|grukmar|frostgard|zuraldi|elenoria|umbrakor|contia|wyrmreach)-.*(?:house|inn|shop|post)-/u;

/** One eighth of the homes, inns, shops and posts of all regions, in the harshest places there are. */
export function siteShare(share: number): void {
  test(`every room can be walked to in harsh places, share ${share + 1} of ${SHARES}`, () => {
    const shut: string[] = [];
    const designs = HOUSE_PRESETS.filter(({ id }) => LIVED_IN.test(id)).filter((_, index) => index % SHARES === share);
    for (const { id } of designs) {
      for (const site of HARSH) {
        const rooms = roomsReached(generateHouse(createHouseRecipe(id, {}, site), { interior: true }));
        if (rooms.includes(false)) shut.push(`${id} in ${site.biome}: ${rooms.filter(Boolean).length} of ${rooms.length} rooms`);
      }
    }
    expect(designs.length).toBeGreaterThan(10);
    expect(shut).toEqual([]);
  }, 900_000);
}
