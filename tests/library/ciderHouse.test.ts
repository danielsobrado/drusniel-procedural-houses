import { Vector4, type Mesh } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { hasOpenArch } from '../../src/engine/openArch';
import type { HousePart, HouseSlot } from '../../src/library/HouseMesh';
import { generateHouse } from '../../src/library/generateHouse';
import { createHouseRecipe } from '../../src/library/presets';
import { createHouseObject } from '../../src/library/three/houseObject';
import { placeEaveStone } from '../../src/library/three/eaveStone';

type Corner = { readonly at: readonly [number, number, number]; readonly n: readonly [number, number, number]; readonly fire: number };

const recipe = (seed = 7) => createHouseRecipe('zuraldi-inn-tavern', { seed });
const open = generateHouse(recipe(), { interior: true });
const triple = (list: Float32Array, k: number) => [list[k * 3], list[k * 3 + 1], list[k * 3 + 2]] as [number, number, number];
const corners = (parts: readonly HousePart[], slot: HouseSlot): Corner[] => parts.filter((part) => part.slot === slot).flatMap(({ positions, normals, room }) =>
  Array.from({ length: positions.length / 3 }, (_, k) => ({ at: triple(positions, k), n: triple(normals, k), fire: room?.[k * 2 + 1] ?? 0 })));

/** Inner and outer face of its walls, and where the storeys part. */
const [INNER, OUTER, CEILING, UPSTAIRS] = [4.2, 4.6, 2.79, 2.91];

describe('the cider house', () => {
  it('lights every piece of its front wall by the fire of its own storey', () => {
    const wall = corners(open.parts, 'mortar').filter(({ at: [x, y, z], n }) => n[2] < -0.9 && Math.abs(z - INNER) < 0.02 && x > 0.2 && x < 4 && y > 0.6);
    const [below, above] = [wall.filter(({ at }) => at[1] < CEILING), wall.filter(({ at }) => at[1] > UPSTAIRS + 0.02)];
    expect(below.length).toBeGreaterThan(50);
    expect(above.length).toBeGreaterThan(50);
    expect(Math.min(...below.map(({ fire }) => fire))).toBeGreaterThan(0);
    expect(Math.max(...above.map(({ fire }) => fire))).toBe(0);
  });

  it('has panes of one sheet, with sides at the frame alone', () => {
    const window = open.interior!.rooms[0]!.openings.find(({ kind, normal, width }) => kind === 'window' && normal[1] === 1 && width > 1.2)!;
    const [left, right] = [window.centre[0] - window.width / 2, window.centre[0] + window.width / 2];
    const sides = corners(open.parts, 'recess').filter(({ at: [x, y, z], n }) => Math.abs(n[0]) > 0.9 && z > 4 && y < CEILING && x > left - 0.05 && x < right + 0.05);
    expect(sides.length).toBeGreaterThan(0);
    for (const { at: [x] } of sides) expect(Math.min(x - left, right - x)).toBeLessThan(0.01);
  });

  it('ends its beams in the walls and under the roof', () => {
    const beams = corners(open.parts, 'room').filter(({ at: [, y] }) => y > CEILING - 0.25 && y < CEILING);
    expect(Math.max(...beams.map(({ at }) => at[2]))).toBeLessThan(OUTER - 0.02);
    const attic = corners(open.parts, 'room').filter(({ at }) => at[1] > 6.8);
    expect(attic.length).toBeGreaterThan(0);
    // The slope comes down to the eaves at 5.
    expect(Math.max(...attic.map(({ at }) => Math.abs(at[0])))).toBeLessThan(4);
  });

  it('cuts the head of its cellar door to the arch', () => {
    const heads = corners(open.parts, 'wood').filter(({ at: [x, y, z], n }) => n[1] > 0.2 && x > -5 && x < -3.7 && z > 1.8 && z < 2.1 && y > 1.2 && y < 1.95);
    expect(new Set(heads.map(({ at }) => at[1].toFixed(2))).size).toBeGreaterThanOrEqual(6);
  });

  it('keeps one stone wet at the front end of its eaves, and none where there is no stone', () => {
    const at = placeEaveStone(open, new Vector4());
    expect(at.w).toBeGreaterThan(0);
    expect([at.x > 4.5, at.y > 5, at.z > 4]).toEqual([true, true, true]);
    // The tiles sag over the stones above it.
    const higher = corners(open.parts, 'stone').filter(({ at: [x, y, z] }) => y > 5 && y < at.y - 0.01 && Math.hypot(x - at.x, z - at.z) < 0.5);
    expect(higher).toEqual([]);
    expect(placeEaveStone({ parts: open.parts.filter(({ slot }) => slot !== 'stone') }, at).w).toBe(0);
  });

  it('lays no jamb in one plane with the side of its opening', () => {
    // The cellar door's near side at 0.91, and the portal's left one at -2.09, over their footings.
    const planes = [
      { of: ({ at, n }: Corner) => at[0] < -4.55 && at[1] > 1.1 && at[1] < 1.55 && n[2] > 0.99, axis: 2, near: 0.907 },
      { of: ({ at, n }: Corner) => at[2] > 4.15 && at[1] > 1.1 && at[1] < 1.55 && n[0] > 0.99, axis: 0, near: -2.09 },
    ] as const;
    for (const { of, axis, near } of planes) {
      const lies = (slot: HouseSlot) => corners(open.parts, slot).filter((corner) => of(corner) && Math.abs(corner.at[axis] - near) < 0.03).map(({ at }) => at[axis]);
      const [jamb, reveal] = [lies('stone'), lies('mortar')];
      expect(jamb.length).toBeGreaterThan(0);
      expect(reveal.length).toBeGreaterThan(0);
      expect(Math.min(...jamb) - Math.max(...reveal)).toBeGreaterThan(0.005);
    }
  });

  it('stands open to the street, and a cottage does not', () => {
    expect(hasOpenArch(recipe())).toBe(true);
    expect(hasOpenArch(createHouseRecipe('house-cottage'))).toBe(false);
  });

  it('draws the depth of its rooms first, and of a shut house nothing twice', () => {
    const named = (interior: boolean): number => {
      const object = createHouseObject(recipe(), [interior ? open : generateHouse(recipe())]);
      const found: Mesh[] = [];
      object.object.traverse((child) => { if (child.name === 'first-depth') found.push(child as Mesh); });
      object.dispose();
      return found.length;
    };
    expect(named(true)).toBeGreaterThan(3);
    expect(named(false)).toBe(0);
  });
});
