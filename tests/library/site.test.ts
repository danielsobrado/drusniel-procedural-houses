import { expect, test } from 'vitest';
import { HOUSE_BIOMES, generateHouse, normalizeHouseSite, serializeHouseRecipe, siteKey, siteTraits, siteWeather, type BiomeId, type HouseRecipe, type HouseSite } from '../../src/library/index';
import { HOUSE_PRESETS, createHouseRecipe } from '../../src/library/presets';

interface Volume { readonly kind: string; readonly surface?: string; readonly elevation?: number; readonly roof: { readonly rise: number; readonly overhang: number } }
const main = ({ composition }: HouseRecipe): Volume => (composition.primitives as readonly Volume[]).find(({ roof }) => roof)!;
const at = (design: string, site: HouseSite): HouseRecipe => createHouseRecipe(design, {}, site);
const colorOf = (recipe: HouseRecipe, slot: string): string => (Object.entries(recipe.materialLibrary.presets).find(([id]) => id.endsWith(slot))?.[1] as { baseColor: string }).baseColor;

test('the biomes are those of Azgaar, in its order', () => {
  expect(HOUSE_BIOMES.map(({ azgaar }) => azgaar)).toEqual([...Array(13).keys()]);
  expect(HOUSE_BIOMES.map(({ id }) => id)).toEqual(['marine', 'hotDesert', 'coldDesert', 'savanna', 'grassland', 'tropicalSeasonal', 'temperateDeciduous', 'tropicalRainforest', 'temperateRainforest', 'taiga', 'tundra', 'glacier', 'wetland']);
});

test('without a place a design is as it was drawn', () => {
  for (const id of ['contia-house-townhouse', 'house-cottage', 'stonehold-mountain-gate']) expect(createHouseRecipe(id, {}, null)).toEqual(createHouseRecipe(id));
});

test('height cools, and the sea and the wet are felt', () => {
  expect(siteTraits({ biome: 'grassland' })).toMatchObject({ cold: 0, hot: 0, damp: 0, dry: 0, high: 0, coast: 0 });
  expect(siteTraits({ biome: 'grassland', height: 3500 })).toMatchObject({ cold: 2, high: 2 });
  expect(siteTraits({ biome: 'grassland', sea: 0.2, humidity: 0.95 })).toMatchObject({ coast: 2, damp: 2 });
  expect(siteWeather({ biome: 'glacier' }).snow).toBeGreaterThan(siteWeather({ biome: 'taiga' }).snow);
  expect(siteWeather({ biome: 'hotDesert' }).moss).toBeLessThan(0);
});

test('roofs are steep in the snow and flat with wide eaves in the heat', () => {
  const [snow, home, desert] = [at('contia-house-townhouse', { biome: 'glacier' }), createHouseRecipe('contia-house-townhouse'), at('contia-house-townhouse', { biome: 'hotDesert', humidity: 0.4 })].map(main);
  expect(snow!.roof.rise).toBeGreaterThan(home!.roof.rise);
  expect(desert!.roof.rise).toBeLessThan(home!.roof.rise);
  expect(desert!.roof.overhang).toBeGreaterThan(home!.roof.overhang);
  expect(at('house-cottage', { biome: 'glacier' }).roofPitch).toBeGreaterThan(createHouseRecipe('house-cottage').roofPitch);
});

test('a people answers a place in its own way', () => {
  // Ice where it is cold and nothing grows; in a desert there is no ice to cut.
  const [glacier, desert, taiga, wetland] = (['glacier', 'hotDesert', 'taiga', 'wetland'] as BiomeId[]).map((biome) => at('frostgard-house-cottage', { biome }));
  expect([glacier, desert, taiga].map((recipe) => main(recipe!).surface)).toEqual(['masonry', 'masonry', 'planks']);
  expect(colorOf(glacier!, 'masonry')).not.toBe(colorOf(desert!, 'masonry'));
  expect(colorOf(desert!, 'masonry')).not.toMatch(/^#b[0-9a-f]d/u);
  expect(main(wetland!).elevation).toBeGreaterThan(1);
  // Hewn rock is no render: the sun does not bleach it.
  expect(colorOf(at('umbrakor-house-courtyard', { biome: 'hotDesert' }), 'plaster')).toBe(colorOf(createHouseRecipe('umbrakor-house-courtyard'), 'plaster'));
});

test('places that ask for the same share one house', () => {
  const [a, b] = [{ biome: 'grassland', height: 120, sea: 40 }, { biome: 'temperateDeciduous', height: 700, sea: 22 }] as const;
  expect(siteKey(a)).toBe(siteKey(b));
  expect(serializeHouseRecipe(at('lumeshire-inn-tavern', a))).toBe(serializeHouseRecipe(at('lumeshire-inn-tavern', b)));
  const keys = new Set(HOUSE_BIOMES.flatMap(({ id }) => [0, 1000, 2500, 4000].flatMap((height) => [0.05, 0.5, 0.95].flatMap((humidity) => [0.2, 3, 50].map((sea) => siteKey({ biome: id, height, humidity, sea }))))));
  expect(keys.size).toBeLessThan(200);
});

test('anything may stand in a link', () => {
  expect(normalizeHouseSite(null)).toBeNull();
  expect(normalizeHouseSite({ biome: 'moon' })).toBeNull();
  expect(normalizeHouseSite({ biome: 'marine', height: 1e9, humidity: 'wet', sea: -4 })).toEqual({ biome: 'marine', height: 4500, humidity: 0.7, sea: 0 });
});

test('every region can be built in every biome', () => {
  const designs = HOUSE_PRESETS.filter(({ id }) => /^(?:lumeshire|stonehold|grukmar|frostgard|zuraldi|elenoria|umbrakor|contia|wyrmreach)-/u.test(id));
  for (const { id } of designs) for (const { id: biome } of HOUSE_BIOMES) for (const height of [100, 2400]) expect(() => at(id, { biome, height }), `${id} in ${biome}`).not.toThrow();
  for (const [index, id] of ['lumeshire-house-cottage', 'stonehold-house-double', 'grukmar-orc-post-watch', 'grukmar-goblin-post-camp', 'frostgard-house-longhouse', 'zuraldi-inn-tavern', 'elenoria-house-round', 'umbrakor-ruin-hall', 'contia-house-row', 'wyrmreach-house-double'].entries()) {
    const { id: biome } = HOUSE_BIOMES[(index * 5 + 1) % 13]!;
    expect(generateHouse(at(id, { biome }), { level: 'far' }).stats.triangles, `${id} in ${biome}`).toBeGreaterThan(100);
  }
}, 60_000);
