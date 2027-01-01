import { describe, expect, test } from 'vitest';
import { resolveGeneratedHouseGrammar } from '../../src/kernel/workshop/village/GeneratedHouseGrammar.js';
import { HOUSE_DRESSINGS, STONE_CORNERED_VARIANTS } from '../../src/kernel/workshop/village/HouseDressing.js';
import { generatedHouseDesign } from '../../src/kernel/workshop/village/variants/GeneratedHouse.js';
import { rowhouseDesign } from '../../src/kernel/workshop/village/variants/RowHouse.js';
import { shopDesign } from '../../src/kernel/workshop/village/variants/Shop.js';
import { townhouseDesign } from '../../src/kernel/workshop/village/variants/TownHouse.js';
import {
  generateHouse, normalizeHouseRecipe, parseHouseRecipe, serializeHouseRecipe, type HouseDressing, type HouseRecipeInput
} from '../../src/library/index';
import fixture from '../fixtures/world-builder-recipes.json';

interface Opening { readonly id: string; readonly kind: string; readonly at: readonly number[]; readonly yaw: number; readonly size: readonly number[] }
interface Pooled { readonly key: string; readonly recipe: HouseRecipeInput & { readonly openDoorId?: string }; readonly openings: readonly Opening[] }
/** What the game's towns are built from: scripts/export-house-style-recipes.mjs of the world builder. */
const recipes = fixture.recipes as unknown as readonly Pooled[];

interface Storey { readonly dressing?: string; readonly box: Readonly<Record<string, number>> }
type Design = (recipe: object) => { readonly storeys: readonly Storey[] };
const DESIGNS: Readonly<Record<string, Design>> = {
  generated: generatedHouseDesign, rowhouse: rowhouseDesign, shop: shopDesign, townhouse: townhouseDesign
};
const STONE: readonly HouseDressing[] = ['quoined', 'stone'];
const house = (variant: string, dressing?: HouseDressing, seed = 7) => normalizeHouseRecipe({ archetype: 'house', variant, width: 9, depth: 8, height: 8.5, seed, dressing });

describe('the towns of the game', () => {
  test('lose nothing of their recipes', () => {
    expect(recipes.length).toBe(308);
    for (const { key, recipe } of recipes) {
      const read = normalizeHouseRecipe(recipe, { strict: true });
      expect(read, key).toMatchObject(recipe);
      expect(parseHouseRecipe(serializeHouseRecipe(read)), key).toEqual(read);
    }
    expect(new Set(recipes.map(({ recipe }) => recipe.dressing).filter(Boolean))).toEqual(new Set(Object.keys(HOUSE_DRESSINGS)));
  });
});

describe('a dressing', () => {
  test('is kept only where it is named, and an unknown one is refused', () => {
    expect('dressing' in house('shop')).toBe(false);
    expect(house('shop', 'stone').dressing).toBe('stone');
    expect('dressing' in normalizeHouseRecipe({ archetype: 'tower', dressing: 'stone' })).toBe(false);
    expect(() => normalizeHouseRecipe({ archetype: 'house', dressing: 'marble' as HouseDressing })).toThrow('Unknown house dressing: marble');
  });

  test('is a field that a strict reader misses, as any other it does not know', () => {
    expect(() => normalizeHouseRecipe({ archetype: 'tower', dressing: 'stone' }, { strict: true })).toThrow('unknown fields: dressing');
    const odd = { archetype: 'house', storeys: 2, moat: true } as HouseRecipeInput;
    expect(() => normalizeHouseRecipe(odd, { strict: true })).toThrow('unknown fields: storeys, moat');
    expect(() => normalizeHouseRecipe(odd)).not.toThrow();
  });

  test('makes the text of a house version 2, and only then', () => {
    const version = (text: string) => (JSON.parse(text) as { version: number }).version;
    expect(version(serializeHouseRecipe(house('shop')))).toBe(1);
    expect(version(serializeHouseRecipe(house('shop', 'timber')))).toBe(2);
    expect(parseHouseRecipe(serializeHouseRecipe(house('shop', 'quoined')))).toEqual(house('shop', 'quoined'));
    expect(() => parseHouseRecipe('{"format":"drusniel-house","version":3,"recipe":{}}')).toThrow('version 3');
  });
});

describe('stone corners', () => {
  test('stand on the corners below them', () => {
    for (const dressing of STONE) for (const [variant, design] of Object.entries(DESIGNS)) for (let seed = 1; seed < (variant === 'generated' ? 40 : 2); seed += 1) {
      const all = design(house(variant, dressing, seed)).storeys;
      // A wing has corners of its own, and a bay on brackets is timber.
      const main = all.filter((storey) => storey.dressing !== 'timber' && !('skip' in storey));
      expect(main.length).toBeGreaterThan(0);
      for (const { box } of main) for (const edge of ['x0', 'x1', 'z0', 'z1']) expect(box[edge], `${variant} ${seed} ${edge}`).toBe(main[0]!.box[edge]);
    }
  });

  test('leave a timber house jettied', () => {
    for (const variant of ['rowhouse', 'shop', 'townhouse']) {
      const { storeys } = DESIGNS[variant]!(house(variant, 'timber'));
      expect(storeys[1]!.box.z1, variant).toBeGreaterThan(storeys[0]!.box.z1!);
      expect(storeys, variant).toEqual(DESIGNS[variant]!(house(variant)).storeys);
    }
  });

  test('change the jetties and the ground wall of a rolled house, and no other throw', () => {
    for (let seed = 1; seed < 40; seed += 1) for (const dressing of STONE) {
      const { jetties, groundWall, stoneTrim, ...rest } = resolveGeneratedHouseGrammar(house('generated', dressing, seed)) as unknown as Record<string, unknown> & { jetties: number[] };
      const { jetties: _jetties, groundWall: _groundWall, ...plain } = resolveGeneratedHouseGrammar(house('generated', undefined, seed)) as unknown as Record<string, unknown>;
      expect(jetties.every((jetty) => jetty === 0)).toBe(true);
      expect(groundWall).not.toBe('boards');
      expect(stoneTrim).toBe(dressing === 'stone');
      expect(rest).toEqual(plain);
    }
  });

  test('are only for designs that can rise straight', () => {
    for (const variant of STONE_CORNERED_VARIANTS) for (const dressing of STONE) expect(generateHouse(house(variant, dressing)).stats.triangles, `${variant} ${dressing}`).toBeGreaterThan(0);
  });
});

/** How far tiles laid one by one and hand-cut stones may stand out past plain ones, in metres. */
const LAID_REACH = 0.25;
/** One house of every design and dressing the towns use. */
const samples = [...new Map(recipes.filter(({ recipe }) => recipe.archetype === 'house')
  .map((pooled) => [`${pooled.recipe.variant} ${pooled.recipe.dressing ?? 'timber'}`, pooled])).entries()];

describe('a dressed house in a street', () => {
  test.each(samples)('keeps the openings, the footprint and a part of the triangles: %s', (_name, { recipe, openings }) => {
    const dressed: HouseRecipeInput = { ...recipe, dressing: recipe.dressing ?? 'timber' };
    const near = generateHouse(dressed), street = generateHouse(dressed, { level: 'street', components: true });
    expect(street.stats.triangles).toBeLessThan(near.stats.triangles / 1.5);
    for (const axis of [0, 2]) {
      expect(Math.abs(street.bounds.min[axis]! - near.bounds.min[axis]!)).toBeLessThan(LAID_REACH);
      expect(Math.abs(street.bounds.max[axis]! - near.bounds.max[axis]!)).toBeLessThan(LAID_REACH);
    }
    const built = new Map(street.components!.map((component) => [component.id, component]));
    for (const { id, at } of openings) {
      const pivot = built.get(id)?.pivot;
      // The door a house stands open at has no leaf to find.
      if (!pivot) { expect(id).toMatch(/^door/); continue; }
      expect(Math.hypot(pivot[0]! - at[0]!, pivot[2]! - at[2]!), id).toBeLessThan(0.1);
    }
  });

  /** Every cottage: its ground storey is so low that its door nearly reaches the beams. */
  const cottages = recipes.filter(({ recipe }) => recipe.variant === 'cottage').map((pooled) => [pooled.key, pooled] as const);
  test.each([...samples, ...cottages])('can be walked into through its open door: %s', (_name, { recipe, openings }) => {
    const door = openings.find(({ id }) => id === recipe.openDoorId);
    if (!door) return;
    const [x, , z] = door.at as [number, number, number], half = door.size[0]! / 2 - 0.15;
    let inTheWay = 0;
    for (const { positions } of generateHouse({ ...recipe, dressing: recipe.dressing ?? 'timber' }, { level: 'street' }).parts) {
      for (let at = 0; at < positions.length; at += 3) {
        const up = positions[at + 1]!;
        if (Math.abs(positions[at]! - x) < half && up > 0.2 && up < 1.5 && Math.abs(positions[at + 2]! - z) < 0.4) inTheWay += 1;
      }
    }
    expect(inTheWay).toBe(0);
  });

  test('has dressed stone at its corners when the dressing says so', () => {
    const stone = (dressing: HouseDressing) => generateHouse(house('rowhouse', dressing), { level: 'street' }).parts
      .filter(({ slot }) => slot === 'stone').reduce((sum, { indices }) => sum + indices.length, 0);
    expect(stone('quoined')).toBeGreaterThan(stone('timber'));
    expect(stone('stone')).toBeGreaterThan(stone('quoined'));
  });
});

describe('hewn stonework', () => {
  const castles = ['tower', 'square-tower', 'gatehouse', 'manor'] as const;
  const stones = (recipe: HouseRecipeInput) => generateHouse(recipe, { level: 'street' }).parts
    .filter(({ slot }) => slot === 'stone').reduce((sum, { indices }) => sum + indices.length, 0);

  test('is kept by castles, dropped by the rest, and makes the text version 2', () => {
    for (const archetype of castles) expect(normalizeHouseRecipe({ archetype, stonework: 'hewn' }).stonework, archetype).toBe('hewn');
    expect('stonework' in normalizeHouseRecipe({ archetype: 'tower' })).toBe(false);
    expect('stonework' in normalizeHouseRecipe({ archetype: 'house', stonework: 'hewn' })).toBe(false);
    expect(() => normalizeHouseRecipe({ archetype: 'tower', stonework: 'rough' as 'hewn' })).toThrow('Unknown stonework: rough');
    expect((JSON.parse(serializeHouseRecipe(normalizeHouseRecipe({ archetype: 'tower', stonework: 'hewn' }))) as { version: number }).version).toBe(2);
  });

  test.each(castles)('cuts the stones of a %s and leaves its openings where they were', (archetype) => {
    const recipe: HouseRecipeInput = { archetype, seed: 5 };
    const openings = (input: HouseRecipeInput) => generateHouse(input, { level: 'street', components: true }).components!
      .filter(({ kind }) => kind === 'door' || kind === 'window').map(({ id }) => id).sort();
    expect(stones({ ...recipe, stonework: 'hewn' })).not.toBe(stones(recipe));
    expect(openings({ ...recipe, stonework: 'hewn' })).toEqual(openings(recipe));
  });
});
