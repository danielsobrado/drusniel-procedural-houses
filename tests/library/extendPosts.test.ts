import { expect, test } from 'vitest';
import {
  addExtension, editableParts, editHouse, generateHouse, NO_EDITS, normalizeHouseRecipe, parseHouseRecipe, raiseExtension, serializeHouseRecipe, standOnPosts,
  type HouseEdits, type HouseRecipe
} from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { sketchHouse } from '../../src/library/sketchHouse';
import { createHouseWalkMap } from '../../src/library/walkMap';
import { layPosts } from '../../src/kernel/workshop/village/PostLayout.js';
import { rainsIn } from './roofed';
import { roomsReached } from './walkable';

const designed = (id: string): HouseRecipe => normalizeHouseRecipe({ ...createHouseRecipe(id), seed: 7 });

test('posts keep out of the way and no beam reaches too far', () => {
  expect(layPosts(3, 1.8)).toHaveLength(3 - 1 + (3 - 0.32 > 2.7 ? 1 : 0));
  const way = { u0: 2, u1: 3, v0: 0, v1: Infinity };
  const posts = layPosts(5, 2, [way]) as [number, number][];
  expect(posts.every(([u]) => u < way.u0 || u > way.u1)).toBe(true);
  expect(layPosts(5, 2, [{ u0: 0, u1: 0.6, v0: 0, v1: Infinity }])).toBeNull();
  expect(layPosts(8, 2, [{ u0: 1.5, u1: 6.5, v0: 0, v1: Infinity }])).toBeNull();
});

/** A house with a wing over a passage. */
function lifted(recipe: HouseRecipe, side: 'left' | 'right'): HouseEdits {
  const wing = addExtension(recipe, NO_EDITS, 'wing', side);
  const tall = raiseExtension(recipe, wing.edits, wing.id!);
  const { edits, conflict } = standOnPosts(recipe, tall.edits, wing.id!);
  expect(conflict).toBeNull();
  expect(edits.extensions[0]).toMatchObject({ posts: true, storeys: 2 });
  return edits;
}

test.each([['house-shop', 'right'], ['stonehold-inn-lodge', 'left']] as const)('%s: one walks under a wing on posts, and it is dry in its rooms', (id, side) => {
  const recipe = designed(id);
  const edits = lifted(recipe, side);
  const mesh = generateHouse(editHouse(recipe, edits), { interior: true });
  expect(rainsIn(recipe, edits, mesh)).toEqual([]);
  expect(roomsReached(mesh)).not.toContain(false);
  // Along the wall under its middle, with the head free.
  const [x0, z0, x1, z1] = outlineBox(recipe, edits);
  const walk = createHouseWalkMap(mesh);
  for (let t = 0; t <= 1; t += 0.05) {
    const [x, z] = [(x0 + x1) / 2, z0 - 0.5 + (z1 - z0 + 1) * t];
    const [kx, kz] = walk.keepOut(x, z, 0, 0.25);
    expect(Math.hypot(kx - x, kz - z)).toBeLessThan(0.02);
    expect(walk.ceilingOver(x, z, 0.5) ?? 9).toBeGreaterThan(1.95);
  }
  expect(sketchHouse(editHouse(recipe, edits))).not.toBeNull();
}, 60_000);

function outlineBox(recipe: HouseRecipe, edits: HouseEdits): [number, number, number, number] {
  const { outline } = editableParts(recipe, edits).parts.find(({ kind }) => kind === 'wing')!;
  const [xs, zs] = [outline.map(([x]) => x), outline.map(([, , z]) => z)];
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

test.each(['house-townhouse', 'lumeshire-house-cottage', 'timber-cottage'])('%s: a porch stands before the door and lets everybody in', (id) => {
  const recipe = designed(id);
  const { edits, id: porch } = addExtension(recipe, NO_EDITS, 'wing', 'front', undefined, true);
  expect(porch).not.toBeNull();
  const house = editHouse(recipe, edits);
  expect(parseHouseRecipe(serializeHouseRecipe(house))).toEqual(house);
  const mesh = generateHouse(house, { interior: true });
  expect(rainsIn(recipe, edits, mesh)).toEqual([]);
  expect(roomsReached(mesh)).not.toContain(false);
}, 60_000);

test('walls come back when it is taken off its posts', () => {
  const recipe = designed('house-shop');
  const { edits, id } = addExtension(recipe, NO_EDITS, 'lean-to', 'back');
  const open = standOnPosts(recipe, edits, id!);
  expect(open.edits.extensions[0]).toMatchObject({ posts: true, height: 2.2 });
  const { posts: _posts, ...closed } = standOnPosts(recipe, open.edits, id!).edits.extensions[0]!;
  expect(closed.height).toBe(2);
  expect(_posts).toBeUndefined();
});

test('a low house says why its wing cannot be walked under', () => {
  const recipe = designed('house-cottage');
  const { edits, id } = addExtension(recipe, NO_EDITS, 'wing', 'back');
  const tried = standOnPosts(recipe, edits, id!);
  expect(tried.conflict).toMatch(/too low/u);
  expect(tried.edits.extensions[0]!.posts).toBeUndefined();
});
