import { describe, expect, it } from 'vitest';
import { editableOpenings, editHouse, generateHouse, moveOpening, NO_EDITS, normalizeHouseEdits, normalizeHouseRecipe, pathCuts, type HouseCut } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

const across = (width: number, x = 1): { width: number; points: { x: number; z: number }[] } => ({ width, points: [{ x, z: 14 }, { x, z: -14 }] });
const HOUSES = ['house-tavern', 'zuraldi-house-cottage', 'grukmar-orc-house-longhouse', 'wyrmreach-house-cottage'];

describe('windows moved by hand', () => {
  it.each(HOUSES)('%s: a window stands where it was put, and everything else where it was', (id) => {
    const recipe = createHouseRecipe(id);
    const before = editableOpenings(recipe, NO_EDITS);
    const window = before.find(({ door }) => !door)!;
    const moved = [0.4, -0.4].map((by) => moveOpening(recipe, NO_EDITS, window.key, { ...window, along: window.along + by, height: window.height + 0.1 })).find(({ place, conflict }) => place && !conflict)!;
    const after = editableOpenings(recipe, moved.edits);
    const own = after.find(({ key }) => key === window.key)!;
    expect(own.along).toBeCloseTo(moved.place!.along, 1);
    expect(own.height).toBeCloseTo(moved.place!.height, 2);
    for (const other of before) if (other !== window) expect(after.find(({ key }) => key === other.key)!.along).toBeCloseTo(other.along, 3);
  });

  it('keeps off the next window and inside the wall', () => {
    const recipe = createHouseRecipe('house-tavern');
    const all = editableOpenings(recipe, NO_EDITS);
    for (const window of all.filter(({ door }) => !door)) {
      const { edits, place } = moveOpening(recipe, NO_EDITS, window.key, { ...window, along: window.along + 40 });
      if (!place) continue;
      for (const other of editableOpenings(recipe, edits)) {
        if (other.key === window.key || other.out.join() !== window.out.join() || other.foot > place.foot + place.height || other.foot + other.height < place.foot) continue;
        expect(Math.abs(other.along - place.along)).toBeGreaterThan((other.width + place.width) / 2);
      }
    }
  });

  it('adds up steps, and refuses what is not there', () => {
    const recipe = createHouseRecipe('house-tavern');
    const window = editableOpenings(recipe, NO_EDITS).find(({ door }) => !door)!;
    const once = moveOpening(recipe, NO_EDITS, window.key, { ...window, foot: window.foot + 0.1 });
    const twice = moveOpening(recipe, once.edits, window.key, { ...once.place!, foot: once.place!.foot + 0.1 });
    expect(twice.edits.openings![window.key]!.up).toBeCloseTo(once.edits.openings![window.key]!.up + twice.place!.foot - once.place!.foot, 3);
    expect(moveOpening(recipe, NO_EDITS, 'structure-main/nothing', window).place).toBeNull();
    expect(() => normalizeHouseEdits({ openings: { 'no slash': { along: 1 } } })).toThrow();
  });

  it('leaves a house without edits as it always was', () => {
    expect(normalizeHouseEdits({ openings: {}, cuts: [] })).toEqual(NO_EDITS);
    expect(normalizeHouseEdits({ openings: { 'a/b': { along: 0 } } })).toEqual(NO_EDITS);
  });
});

describe('paths that open a house', () => {
  const cutsIn = (id: string, width: number): readonly HouseCut[] => pathCuts(createHouseRecipe(id), NO_EDITS, [across(width)]);

  it.each(HOUSES)('%s: a narrow path makes a door, a wide one arches side by side', (id) => {
    const [narrow, wide] = [cutsIn(id, 1.2), cutsIn(id, 4)];
    expect(narrow.length).toBeGreaterThan(0);
    expect(narrow.every(({ kind }) => kind === 'door')).toBe(true);
    expect(wide.every(({ kind }) => kind === 'arch')).toBe(true);
    expect(wide.length).toBeGreaterThan(1);
    const recipe = editHouse(createHouseRecipe(id), { cuts: wide });
    expect(normalizeHouseRecipe(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
    expect(generateHouse(recipe).stats.triangles).toBeGreaterThan(1000);
  });

  it('arches show through a wall of plaster and timber', () => {
    const recipe = editHouse(createHouseRecipe('house-shop'), { cuts: cutsIn('house-shop', 4) });
    const { interior } = generateHouse(recipe, { interior: true });
    expect(interior!.rooms.length).toBeGreaterThan(0);
  });

  it('leaves a door that the path fits through, and houses it does not reach', () => {
    const recipe = createHouseRecipe('house-tavern');
    const door = editableOpenings(recipe, NO_EDITS).find((one) => one.door)!;
    const x = (door.corners[0][0] + door.corners[1][0]) / 2;
    expect(pathCuts(recipe, NO_EDITS, [{ width: 1, points: [{ x, z: 12 }, { x, z: door.corners[0][2] + 0.3 }] }])).toEqual([]);
    expect(pathCuts(recipe, NO_EDITS, [across(1.2, 30)])).toEqual([]);
    expect(pathCuts(recipe, NO_EDITS, [])).toEqual([]);
  });

  it('does not climb to a raised floor', () => expect(cutsIn('elenoria-house-cottage', 1.2)).toEqual([]));
});
