import { expect, test } from 'vitest';
import { houseOpenings } from '../../src/kernel/workshop/village/HouseGenerator.js';
import {
  generateHouse, houseSizeLimits, normalizeHouseRecipe, resizedHouse, sketchHouse, withLastingEdits,
  type HouseMesh, type HousePart, type HouseRecipe, type HouseRecipeInput
} from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

const cottage = (changes: Partial<HouseRecipe> = {}): HouseMesh => generateHouse({ ...createHouseRecipe('house-cottage'), seed: 7, ...changes }, { components: true });

/** A part's own shape and colours, wherever on the stage it stands. */
function shapeOf({ positions, colors, indices }: HousePart): { readonly corners: number[]; readonly rest: string } {
  const low = [Infinity, Infinity, Infinity];
  positions.forEach((value, index) => { low[index % 3] = Math.min(low[index % 3] as number, value); });
  let hash = 0;
  const add = (value: number): void => { hash = (Math.imul(hash, 31) + value) | 0; };
  colors?.forEach((value) => add(Math.round(value * 20)));
  indices.forEach(add);
  return { corners: Array.from(positions, (value, index) => value - (low[index % 3] as number)), rest: `${positions.length} ${hash}` };
}

/** Whether two shapes are the same to a tenth of a millimetre: a house set elsewhere on its stage rounds differently in the last digit. */
const sameShape = (one: ReturnType<typeof shapeOf> | undefined, other: ReturnType<typeof shapeOf>): boolean =>
  one !== undefined && one.rest === other.rest && one.corners.every((value, index) => Math.abs(value - (other.corners[index] as number)) < 1e-4);

const middle = ({ positions }: HousePart, axis: number): number => {
  let [low, high] = [Infinity, -Infinity];
  for (let index = axis; index < positions.length; index += 3) {
    low = Math.min(low, positions[index] as number);
    high = Math.max(high, positions[index] as number);
  }
  return (low + high) / 2;
};

const shapes = (mesh: HouseMesh, wanted: RegExp): Record<string, ReturnType<typeof shapeOf>> => Object.fromEntries(
  mesh.parts.filter(({ region }) => region && wanted.test(region.id)).map((part) => [part.region?.id, shapeOf(part)]).sort()
);

test('a wider cottage leaves its side walls and their windows as they were', () => {
  const before = cottage();
  const after = cottage({ width: before.bounds.max[0] - before.bounds.min[0] + 4 });
  const sides = /^structure-(main|upper)-(left|right)/u;
  const was = shapes(before, sides);
  expect(Object.keys(was).length).toBeGreaterThan(6);
  const now = shapes(after, sides);
  expect(Object.keys(now)).toEqual(Object.keys(was));
  expect(Object.keys(was).filter((id) => !sameShape(now[id], was[id]!))).toEqual([]);
});

test('paint stays on its window when the wall beside it gets more of them', () => {
  // The last window under the eaves on the left.
  const window = cottage().parts.filter(({ region }) => region && /window/u.test(region.id) && region.family === 'wood')
    .sort((a, b) => middle(a, 0) - middle(b, 0))[0] as HousePart;
  const id = (window.region as { id: string }).id;
  const painted = (width: number): HousePart[] => cottage({ width, materialAreaOverrides: { [id]: 'aged-timber' } }).parts.filter(({ preset, region }) => preset === 'aged-timber' && region?.id === id);
  for (const width of [9, 11, 13, 15.5]) {
    const [part] = painted(width);
    expect(part, `${id} at ${width} m`).toBeDefined();
    expect(middle(part as HousePart, 0), `${id} at ${width} m`).toBeLessThan(-width * 0.3);
    expect(middle(part as HousePart, 2)).toBeCloseTo(middle(window, 2), 0);
  }
});

const openingsOf = houseOpenings as unknown as (recipe: HouseRecipe) => { key: string; componentId: string; hostId: string; centerX: number }[];
const ramp = (from: number, to: number, count: number): number[] => Array.from({ length: count }, (_, index) => from + ((to - from) * index) / (count - 1));

test('over a hundred steps of a drag every opening keeps its name, its wall and its place in the row', () => {
  const base = createHouseRecipe('house-cottage');
  const seen = new Map<string, { host: string; before: string[] }>();
  for (const width of ramp(6, 16, 100)) {
    const walls = new Map<string, { key: string; u: number }[]>();
    for (const { key, hostId, centerX } of openingsOf({ ...base, width })) walls.set(hostId, [...(walls.get(hostId) ?? []), { key, u: centerX }]);
    for (const [host, openings] of walls) {
      const row = openings.filter(({ key }) => /bay/u.test(key)).sort((a, b) => a.u - b.u).map(({ key }) => key);
      expect(new Set(openings.map(({ key }) => key)).size).toBe(openings.length);
      row.forEach((key, index) => {
        const known = seen.get(key);
        if (known) expect(known.host).toBe(host);
        // Whoever stood before it still does, if it is there at all.
        else seen.set(key, { host, before: row.slice(0, index) });
        for (const other of known?.before ?? []) if (row.includes(other)) expect(row.indexOf(other)).toBeLessThan(index);
      });
    }
  }
  expect(seen.size).toBeGreaterThan(8);
});

test('a rolled house stays the same house while it is resized, and an old one is untouched', () => {
  const start = createHouseRecipe('house-generated');
  const wing = (recipe: HouseRecipeInput): string => JSON.stringify([...new Set(openingsOf(normalizeHouseRecipe(recipe)).map(({ hostId }) => hostId))].sort());
  let kept = 0;
  let rerolled = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const recipe = normalizeHouseRecipe({ ...start, seed, width: 9.6, depth: 9 });
    const narrower = { width: 8.6 };
    const was = wing(recipe);
    kept += wing({ ...recipe, ...resizedHouse(recipe, narrower) }) === was ? 1 : 0;
    rerolled += wing({ ...recipe, ...narrower }) === was ? 0 : 1;
    expect(wing({ ...recipe, ...resizedHouse(recipe, { height: recipe.height }) })).toBe(was);
  }
  expect(kept).toBe(40);
  expect(rerolled).toBeGreaterThan(5);
});

test('paint kept under a number moves to the lasting name and looks the same', () => {
  const old: HouseRecipeInput = { ...createHouseRecipe('house-cottage'), materialAreaOverrides: { 'window-4:wood': 'aged-timber', 'structure-main:stone': 'granite-masonry' } };
  const moved = withLastingEdits(old);
  const names = Object.keys(moved.materialAreaOverrides ?? {});
  expect(names).toContain('structure-main:stone');
  expect(names.some((name) => /^window-/u.test(name))).toBe(false);
  const worn = (recipe: HouseRecipeInput): string[] => generateHouse(recipe, { components: true }).parts.map(({ region, preset }) => `${region?.id} ${preset}`);
  expect(worn(moved)).toEqual(worn(old));
  expect(withLastingEdits(moved)).toBe(moved);
});

test('the sketch stands where the finished house will', () => {
  for (const id of ['house-cottage', 'house-tavern', 'house-generated', 'house-barn', 'house-chapel']) {
    const recipe = createHouseRecipe(id);
    const sketch = sketchHouse(recipe);
    const { bounds } = generateHouse(recipe);
    for (const axis of [0, 1, 2] as const) {
      expect(Math.abs((sketch?.bounds.min[axis] as number) - bounds.min[axis]), `${id} low ${axis}`).toBeLessThan(0.5);
      expect(Math.abs((sketch?.bounds.max[axis] as number) - bounds.max[axis]), `${id} high ${axis}`).toBeLessThan(0.5);
    }
  }
  expect(sketchHouse(normalizeHouseRecipe({ archetype: 'tower' }))).toBeNull();
});

test('a design says between which sizes it really changes', () => {
  expect(houseSizeLimits(createHouseRecipe('house-cottage'))).toEqual({ width: [6, 16], depth: [4, 9], height: [4, 8], roofPitch: [15, 60] });
  // A barn's roof is never flatter than its own pitch.
  expect(houseSizeLimits(createHouseRecipe('house-barn')).roofPitch[0]).toBeGreaterThan(38);
  expect(houseSizeLimits(normalizeHouseRecipe({ archetype: 'tower' })).width).toEqual([2, 16]);
});
