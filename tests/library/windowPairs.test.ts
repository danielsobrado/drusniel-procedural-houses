import { expect, test } from 'vitest';
import { windowGroups } from '../../src/kernel/workshop/shapes/ShapeWindowPairs.js';
import { generateHouse, normalizeHouseRecipe, type HouseRecipe } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

const window = (id: string, u: number, more: object = {}): object => ({ id, role: 'window', profile: 'square', at: u / 20, bottom: 1, width: 0.8, height: 1.2, ...more });
const straight = { length: 20, closed: false, neighborExcluded: () => false, point: (u: number, y: number) => [u, y, 0] };
const groupsOf = (openings: object[], suppressed: string[] = []): string[][] =>
  (windowGroups({ id: 'house', primitive: { suppressed }, openings }, straight) as { opening: { id: string } }[][]).map((run) => run.map(({ opening }) => opening.id));

test('windows that stand close share a frame, and others keep their own', () => {
  expect(groupsOf([window('b', 6.2), window('a', 5), window('c', 9)])).toEqual([['a', 'b']]);
  expect(groupsOf([window('a', 5), window('b', 6.2), window('c', 7.4)])).toEqual([['a', 'b', 'c']]);
  expect(groupsOf([window('a', 5), window('b', 6.2, { height: 1.5 })])).toEqual([]);
  expect(groupsOf([window('a', 5), window('b', 6.2, { profile: 'arched' })])).toEqual([]);
  expect(groupsOf([window('a', 5), window('b', 6.2)], ['pair:house:b:a'])).toEqual([]);
});

function built(recipe: HouseRecipe): { mesh: ReturnType<typeof generateHouse>; bulk: (family: string) => number[] } {
  const mesh = generateHouse(recipe, { interior: true, components: true });
  return { mesh, bulk: (family) => mesh.parts.filter(({ region }) => region?.id.endsWith(`:${family}`)).flatMap(({ positions }) => [...positions]) };
}

test('a shared frame leaves the glass, the openings and the rooms as they were', () => {
  const recipe = normalizeHouseRecipe(createHouseRecipe('grukmar-goblin-inn-roadside'));
  const primitives = recipe.composition.primitives as readonly { id: string; openings?: readonly { id: string; role: string }[] }[];
  const apart = normalizeHouseRecipe({
    ...recipe, composition: {
      ...recipe.composition, primitives: primitives.map((entry) => ({
        ...entry, suppressed: entry.openings?.flatMap(({ id }) => entry.openings!.filter((other) => other.id !== id && other.role === 'window').map((other) => `pair:${entry.id}:${id}:${other.id}`))
      }))
    }
  } as never);
  const [shared, single] = [built(recipe), built(apart)];
  expect(shared.bulk('trim')).not.toEqual(single.bulk('trim'));
  expect(shared.bulk('glazing')).toEqual(single.bulk('glazing'));
  expect(shared.mesh.interior!.openings).toEqual(single.mesh.interior!.openings);
  expect(shared.mesh.interior!.rooms.map(({ area }) => area)).toEqual(single.mesh.interior!.rooms.map(({ area }) => area));
}, 60_000);
