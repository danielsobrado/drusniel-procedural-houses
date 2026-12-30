import { describe, expect, it } from 'vitest';
import { RULES } from '../../src/library/extend/edits';
import { editableOpenings, editHouse, generateHouse, moveOpening, NO_EDITS, normalizeHouseEdits, normalizeHouseRecipe, pathCuts, type EditableOpening, type HouseCut } from '../../src/library/index';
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

  it('pushes a neighboring window aside cleanly when dragged onto it', () => {
    const recipe = createHouseRecipe('house-tavern');
    const before = editableOpenings(recipe, NO_EDITS);
    const sameWall = (a: EditableOpening, b: EditableOpening): boolean =>
      a.key !== b.key &&
      a.key.split('/')[0] === b.key.split('/')[0] &&
      a.out.join() === b.out.join() &&
      a.foot < b.foot + b.height &&
      a.foot + a.height > b.foot;
    const target = before.find((a) => !a.door && before.some((b) => !b.door && sameWall(a, b)))!;
    const neighbor = before.find((b) => !b.door && sameWall(target, b))!;
    expect(target).toBeDefined();
    expect(neighbor).toBeDefined();

    const { edits, place, conflict } = moveOpening(recipe, NO_EDITS, target.key, { ...target, along: neighbor.along });
    expect(conflict).toBeNull();
    expect(place).not.toBeNull();
    expect(place!.along).toBeCloseTo(neighbor.along, 2);

    const after = editableOpenings(recipe, edits);
    const movedTarget = after.find(({ key }) => key === target.key)!;
    const pushedNeighbor = after.find(({ key }) => key === neighbor.key)!;
    expect(Math.abs(pushedNeighbor.along - neighbor.along)).toBeGreaterThan(0.1);
    expect(Math.abs(movedTarget.along - pushedNeighbor.along)).toBeGreaterThanOrEqual(
      (movedTarget.width + pushedNeighbor.width) / 2 + RULES.window.gap - 1e-3
    );
    for (const other of after) {
      if (!sameWall(movedTarget, other)) continue;
      expect(Math.abs(movedTarget.along - other.along)).toBeGreaterThanOrEqual(
        (movedTarget.width + other.width) / 2 + RULES.window.gap - 1e-3
      );
    }
  });

  it('house-cottage has zero overlapping openings initially and after dragging or resizing', () => {
    const recipe = createHouseRecipe('house-cottage');
    const assertNoOverlaps = (openings: readonly EditableOpening[], label: string): void => {
      for (let i = 0; i < openings.length; i += 1) {
        const a = openings[i]!;
        for (let j = i + 1; j < openings.length; j += 1) {
          const b = openings[j]!;
          if (a.key.split('/')[0] !== b.key.split('/')[0] || a.out.join() !== b.out.join()) continue;
          if (a.foot >= b.foot + b.height || a.foot + a.height <= b.foot) continue;
          expect(Math.abs(a.along - b.along), `${label}: ${a.key} vs ${b.key}`).toBeGreaterThanOrEqual(
            (a.width + b.width) / 2 - 1e-3
          );
        }
      }
    };

    const initial = editableOpenings(recipe, NO_EDITS);
    expect(initial.length).toBeGreaterThan(0);
    assertNoOverlaps(initial, 'initial');

    for (const window of initial.filter(({ door }) => !door)) {
      const sibling = initial.find(
        (other) =>
          other.key !== window.key &&
          other.key.split('/')[0] === window.key.split('/')[0] &&
          other.out.join() === window.out.join() &&
          other.foot < window.foot + window.height &&
          other.foot + other.height > window.foot
      );
      const drags = [
        ...(sibling ? [{ ...window, along: sibling.along }] : []),
        { ...window, along: window.along + 2 },
        { ...window, along: window.along - 2 },
        { ...window, width: window.width + 0.5, height: window.height + 0.3 }
      ];
      for (const asked of drags) {
        const { edits, place } = moveOpening(recipe, NO_EDITS, window.key, asked);
        if (!place) continue;
        assertNoOverlaps(editableOpenings(recipe, edits), `${window.key} -> ${asked.along.toFixed(2)}`);
      }
    }
  });

  it('morphs a ground-floor window into a door of the same style when dragged near the ground, and back to a window when raised', () => {
    const recipe = createHouseRecipe('house-cottage');
    const groundWindow = editableOpenings(recipe, NO_EDITS).find((one) => !one.door && one.foot < 2.2)!;
    expect(groundWindow).toBeDefined();
    // Drag down near the ground (<= 0.35 m) -> becomes a grounded door
    const lowered = moveOpening(recipe, NO_EDITS, groundWindow.key, { ...groundWindow, foot: 0.2 });
    expect(lowered.place).not.toBeNull();
    expect(lowered.place!.foot).toBe(0);
    const asDoor = editableOpenings(recipe, lowered.edits).find((one) => one.key === groundWindow.key)!;
    expect(asDoor.door).toBe(true);
    expect(asDoor.foot).toBe(0);
    expect(generateHouse(editHouse(recipe, lowered.edits)).stats.triangles).toBeGreaterThan(1000);
    // Drag back up above 0.35 m -> returns to being a window
    const raised = moveOpening(recipe, lowered.edits, groundWindow.key, { ...asDoor, foot: 1.1, height: groundWindow.height });
    expect(raised.place).not.toBeNull();
    const asWindow = editableOpenings(recipe, raised.edits).find((one) => one.key === groundWindow.key)!;
    expect(asWindow.door).toBe(false);
    expect(asWindow.foot).toBeGreaterThan(0.35);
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
