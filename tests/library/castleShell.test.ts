import { describe, expect, test } from 'vitest';
import { addExtension, editHouse, generateHouse, generateHouseLevels, houseKey, NO_EDITS, normalizeHouseRecipe, type HouseMesh, type HouseRecipeInput } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { createHouseObject } from '../../src/library/three/index';

/** The castles of the towns that the world builder draws, and the triangles that each may have from far away. */
const TOWN = { topStyle: 'battlements', finish: 'masonry', weathering: 0.3, irregularity: 0.24, seed: 1184 } as const;
const CASTLES: readonly (readonly [string, HouseRecipeInput, number])[] = [
  ['tower', { ...TOWN, archetype: 'tower', width: 6, depth: 2, height: 9 }, 404],
  ['keep', { ...TOWN, archetype: 'square-tower', width: 9, depth: 3, height: 12, ivy: true }, 340],
  ['gate', { ...TOWN, archetype: 'gatehouse', width: 10, depth: 3, height: 7, openDoorId: 'door-1' } as HouseRecipeInput, 800],
  ['wall', { ...TOWN, archetype: 'wall', width: 12, depth: 1.8, height: 6, windows: false }, 140],
  ['hall', { ...TOWN, archetype: 'manor', width: 12, depth: 3, height: 6.5, towerSide: 'left', shape: 'stepped' }, 500]
];

const arrays = (mesh: HouseMesh): unknown => mesh.parts.map(({ slot, positions, normals, uvs, colors, occlusion, indices }) => ({ slot, positions, normals, uvs, colors, occlusion, indices }));

/** Every triangle as its corners and the way it faces. */
function* triangles({ parts }: HouseMesh): Generator<{ slot: string; corners: number[][]; facing: number[]; normal: number[] }> {
  for (const { slot, positions, normals, indices } of parts) {
    for (let i = 0; i < indices.length; i += 3) {
      const at = [0, 1, 2].map((k) => indices[i + k] as number), corners = at.map((vertex) => [...positions.subarray(vertex * 3, vertex * 3 + 3)]);
      const [a, b, c] = corners as [number[], number[], number[]];
      const u = b.map((value, k) => value - a[k]!), v = c.map((value, k) => value - a[k]!);
      const facing = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const normal = [0, 1, 2].map((k) => at.reduce((sum, vertex) => sum + normals[vertex * 3 + k]!, 0) / 3);
      yield { slot, corners, facing, normal };
    }
  }
}

/** How many faces the line through (x, y) along z goes through. */
const crossings = (mesh: HouseMesh, x: number, y: number): number => [...triangles(mesh)].filter(({ corners }) => {
  const sides = corners.map(([ax, ay], k) => { const [bx, by] = corners[(k + 1) % 3]!; return (bx! - ax!) * (y - ay!) - (by! - ay!) * (x - ax!); });
  return sides.every((side) => side > 0) || sides.every((side) => side < 0);
}).length;

describe.each(CASTLES)('the shell of a %s', (_, recipe, budget) => {
  const [middle, far, shell] = generateHouseLevels(recipe, ['middle', 'far', 'shell']) as [HouseMesh, HouseMesh, HouseMesh];

  test('is as light as the world builder has them', () => {
    expect(shell.level).toBe('shell');
    expect(shell.stats.triangles).toBeGreaterThan(80);
    expect(shell.stats.triangles).toBeLessThanOrEqual(budget);
    expect(shell.stats.triangles * 5).toBeLessThan(far.stats.triangles);
    expect(shell.parts.every(({ slot }) => ['stone', 'mortar', 'wood', 'roof', 'recess'].includes(slot))).toBe(true);
  });

  test('keeps the outline, battlements and roof included', () => {
    for (const k of [0, 1, 2] as const) {
      const size = far.bounds.max[k] - far.bounds.min[k];
      expect(Math.abs(shell.bounds.max[k] - far.bounds.max[k])).toBeLessThan(Math.max(0.12, size * 0.02));
      expect(Math.abs(shell.bounds.min[k] - far.bounds.min[k])).toBeLessThan(Math.max(0.12, size * 0.02));
    }
  });

  test('is sound, and every face looks out', () => {
    for (const { positions, normals, uvs, occlusion, indices } of shell.parts) {
      const vertices = positions.length / 3;
      expect([positions, normals, uvs!].every((values) => values.every(Number.isFinite))).toBe(true);
      expect([normals.length, uvs!.length, occlusion.length]).toEqual([vertices * 3, vertices * 2, vertices]);
      expect(indices.every((index) => index < vertices)).toBe(true);
    }
    for (const { facing, normal } of triangles(shell)) expect(facing.reduce((sum, value, k) => sum + value * normal[k]!, 0)).toBeGreaterThan(0);
  });

  test('is the same on every run and leaves the other levels as they were', () => {
    expect(arrays(generateHouse(recipe, { level: 'shell' }))).toEqual(arrays(shell));
    expect(arrays(generateHouse(recipe, { level: 'middle' }))).toEqual(arrays(middle));
    expect(arrays(generateHouse(recipe, { level: 'far' }))).toEqual(arrays(far));
  });
});

test('a shell has the merlons of the castle near by, each as tall', () => {
  const recipe = { ...CASTLES[0]![1], weathering: 0 }, height = 9;
  const tops = (mesh: HouseMesh): number => new Set([...triangles(mesh)].filter(({ slot, corners }) => slot === 'stone' && corners.every(([, y]) => y! > height + 0.25))
    .map(({ corners: [a] }) => Math.round(Math.atan2(a![0]!, a![2]!) / (Math.PI * 2) * 17))).size;
  expect(tops(generateHouse(recipe, { level: 'shell' }))).toBe(tops(generateHouse(recipe, { level: 'middle' })));
});

test('one sees through an open gate, and a shut one has its leaf', () => {
  const open = CASTLES[2]![1], shut = { ...open, openDoorId: undefined } as HouseRecipeInput;
  const [through, closed] = [generateHouse(open, { level: 'shell' }), generateHouse(shut, { level: 'shell' })];
  for (const [x, y] of [[0.03, 0.5], [1, 1.5], [-1, 1.5], [0.03, 3.2]] as const) {
    expect(crossings(through, x, y)).toBe(0);
    expect(crossings(closed, x, y)).toBeGreaterThan(1);
  }
  // Over the arch and beside it stands the wall.
  for (const [x, y] of [[0.03, 5], [1.72, 1]] as const) expect(crossings(through, x, y)).toBeGreaterThan(1);
  expect(closed.parts.some(({ slot }) => slot === 'wood')).toBe(true);
  expect(through.parts.some(({ slot }) => slot === 'wood')).toBe(false);
});

test('its stones have the mean colour of those near by', () => {
  const mean = (mesh: HouseMesh): number[] => {
    const { colors } = mesh.parts.find(({ slot }) => slot === 'stone')!;
    return [0, 1, 2].map((k) => colors!.reduce((sum, value, at) => sum + (at % 3 === k ? value : 0), 0) / (colors!.length / 3));
  };
  for (const style of ['granite', 'limestone', 'sandstone'] as const) {
    const [far, shell] = generateHouseLevels({ ...CASTLES[0]![1], style }, ['far', 'shell']).map(mean) as [number[], number[]];
    shell.forEach((channel, k) => expect(Math.abs(channel - far[k]!)).toBeLessThan(far[k]! * 0.15));
  }
});

test('what has no shell gives its far level for one', () => {
  const tower = normalizeHouseRecipe({ archetype: 'tower' });
  const recipes = [createHouseRecipe('house-cottage'), createHouseRecipe('prop-well'), createHouseRecipe('timber-cottage'),
    editHouse(tower, addExtension(tower, NO_EDITS, 'wing', 'back').edits)];
  for (const recipe of recipes) {
    const [far, shell] = generateHouseLevels(recipe, ['far', 'shell']) as [HouseMesh, HouseMesh];
    expect(shell.level).toBe('shell');
    expect(arrays(shell)).toEqual(arrays(far));
  }
});

test('a shell is kept under a key of its own and is the last level of an object', () => {
  const recipe = normalizeHouseRecipe(CASTLES[1]![1]);
  expect(houseKey('a', 'shell', false, false)).not.toBe(houseKey('a', 'far', false, false));
  const house = createHouseObject(recipe, generateHouseLevels(recipe, ['middle', 'far', 'shell']));
  const distances = (house.object as unknown as { levels: { distance: number }[] }).levels.map(({ distance }) => distance);
  expect(distances).toEqual([...distances].sort((a, b) => a - b));
  expect(new Set(distances).size).toBe(3);
  house.dispose();
});
