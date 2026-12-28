import { describe, expect, it } from 'vitest';
import { FITTINGS, buildShapeFittings, normalizeShapeFittings } from '../../src/kernel/workshop/shapes/fittings/ShapeFittings.js';
import { ShapeMesh } from '../../src/kernel/workshop/shapes/ShapeMesh.js';
import { createHouseWalkMap } from '../../src/library/collision';
import { generateHouse } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { sketchShapes } from '../../src/library/sketchShapes';

const SLOTS = ['inserts', 'trim', 'metal', 'foliage', 'glow', 'water', 'roof'];
const LINE = [[-3, 0], [0, 1], [3, 0]];
type Item = Record<string, unknown> & { is: string };
const NEEDS: Record<string, object> = { palisade: { points: LINE }, boardwalk: { points: LINE }, lava: { points: LINE }, 'rope-bridge': { to: [4, 1] }, clothesline: { to: [4, 1] } };

function build(items: Item[], seed = 3): Record<string, ShapeMesh> {
  const primitive = normalizeShapeFittings({ kind: 'fittings', id: 'things', items });
  const meshes = Object.fromEntries(SLOTS.map((slot) => [slot, new ShapeMesh()]));
  buildShapeFittings({ primitive } as never, meshes as never, { seed } as never);
  return meshes;
}
const recipe = (items: Item[]) => createHouseRecipe('grukmar-orc-house-round', { composition: { version: 1, primitives: [{ id: 'things', kind: 'fittings', label: 'Things', items }] } } as never);

describe('fittings', () => {
  it.each(Object.keys(FITTINGS))('builds a %s of whole numbers that stands on the ground', (is) => {
    const all = Object.values(build([{ is, ...NEEDS[is] }]));
    const [positions, normals] = [all.flatMap((mesh) => [...mesh.positions]), all.flatMap((mesh) => [...mesh.normals])];
    expect(positions.length).toBeGreaterThan(80);
    expect([...positions, ...normals].every(Number.isFinite)).toBe(true);
    const heights = positions.filter((_, index) => index % 3 === 1);
    expect(Math.min(...heights)).toBeGreaterThan(-2.2);
    expect(Math.max(...heights)).toBeLessThan(16);
  });

  it('builds the same again, and another one from another seed', () => {
    const tree: Item[] = [{ is: 'swamp-tree' }];
    expect(build(tree).inserts?.positions).toEqual(build(tree).inserts?.positions);
    expect(build(tree, 4).inserts?.positions).not.toEqual(build(tree).inserts?.positions);
  });

  it('refuses what it does not know', () => {
    expect(() => build([{ is: 'spaceship' }])).toThrow();
    expect(() => build([{ is: 'boat', wheels: 4 }])).toThrow(/wheels/);
    expect(() => build(Array.from({ length: 161 }, () => ({ is: 'bench' })))).toThrow();
  });

  it('tells where fire burns, and in which light', () => {
    const mesh = generateHouse(recipe([{ is: 'campfire', at: [2, 1] }, { is: 'lantern', at: [-3, 0], color: '#58ff6a' }]));
    expect(mesh.fires).toHaveLength(2);
    const [fire, lantern] = [mesh.fires.find(({ open }) => open), mesh.fires.find(({ open }) => !open)];
    expect(fire).toMatchObject({ color: null });
    expect(Math.hypot((fire?.x ?? 9) - 2, (fire?.z ?? 9) - 1)).toBeLessThan(0.2);
    expect(lantern?.color?.[1]).toBeGreaterThan(lantern?.color?.[0] ?? 1);
  });

  it('carries who walks over a boardwalk', () => {
    const mesh = generateHouse(recipe([{ is: 'boardwalk', points: [[0, 5], [0, 0], [0, -5]], height: 0.5, rise: 0 }]));
    const walk = createHouseWalkMap(mesh);
    expect(walk.floorUnder(0.05, -1.03, 1) ?? 0).toBeGreaterThan(0.35);
  });

  it('leaves the clay model to what has walls', () => {
    expect(sketchShapes(recipe([{ is: 'boat' }]))).toBeNull();
    expect(sketchShapes(createHouseRecipe('grukmar-orc-place-war-fort'))?.size).toBeGreaterThan(1);
  });
});
