import { expect, test } from 'vitest';
import { normalizeProject, recipeOf, startProject, withPreset, type Project } from '../../src/app/Project';
import { ProjectStore } from '../../src/app/ProjectStore';
import { withPartAction } from '../../src/app/partActions';
import { partsOf, pulledTo, pullHandle, sizeHandles, sizeText, withSize, type Finished, type SizeHandle } from '../../src/app/resize';
import { generateHouse } from '../../src/library/index';
import { createHouseRecipe, HOUSE_PRESETS } from '../../src/library/presets';

const finishedOf = (project: Project): Finished => ({ recipe: recipeOf(project), bounds: generateHouse(recipeOf(project)).bounds });
const start = startProject('house-cottage');
const grip = (project: Project, id: string, finished: Finished): SizeHandle => sizeHandles(project, finished).handles.find((handle) => handle.id === id) as SizeHandle;

test('a pull of a hundred steps is one step to undo, and survives redo, saving and opening', () => {
  const store = new ProjectStore(start);
  const heard: number[] = [];
  store.onChange((project) => heard.push(recipeOf(project).width));
  const width = grip(start, 'width', finishedOf(start));
  let value = width.value;
  for (let step = 1; step <= 100; step += 1) value = pulledTo(width, step * 0.017);
  expect(heard).toHaveLength(0);
  store.update(withSize(start, 'width', value));
  expect(value).toBeCloseTo(12.4, 5);
  expect(heard).toEqual([12.4]);
  store.undo();
  expect(store.project).toBe(start);
  expect(store.canUndo).toBe(false);
  store.redo();
  expect(recipeOf(store.project).width).toBe(12.4);
  const opened = normalizeProject(JSON.parse(JSON.stringify(store.project)));
  expect(recipeOf(opened)).toEqual(recipeOf(store.project));
});

test('a slider drag that is given up leaves no trace', () => {
  const store = new ProjectStore(start);
  for (let step = 1; step <= 100; step += 1) store.update(withSize(start, 'depth', 6 + step / 100), false);
  store.cancel();
  expect(store.project).toBe(start);
  expect(store.canUndo).toBe(false);
  expect(store.canRedo).toBe(false);
});

test('a step that cannot be built is taken back for good', () => {
  const store = new ProjectStore(start);
  const wider = withSize(start, 'width', 11);
  store.update(wider);
  store.reject(start);
  expect(store.project).toBe(wider);
  store.reject(wider);
  expect(store.project).toBe(start);
  expect(store.canRedo).toBe(false);
});

test('a grip stops where the design does, and says so', () => {
  const width = grip(start, 'width', finishedOf(start));
  expect(pulledTo(width, -50)).toBe(6);
  expect(sizeText(width, 6)).toBe('Width 6.0 m · the least');
  expect(sizeText(width, pulledTo(width, 50))).toBe('Width 16.0 m · the most');
});

test('the wall follows the finger', () => {
  for (const design of ['house-cottage', 'house-tavern', 'house-shop']) {
    const project = withPreset(start, design);
    const finished = finishedOf(project);
    for (const [id, axis] of [['width', 0], ['depth', 2]] as const) {
      const handle = grip(project, id, finished);
      const resized = withSize(project, id, pulledTo(handle, 0.6));
      const moved = generateHouse(recipeOf(resized)).bounds.max[axis] - finished.bounds.max[axis];
      expect(moved, `${design} ${id}`).toBeGreaterThan(0.45);
      expect(moved, `${design} ${id}`).toBeLessThan(0.75);
    }
  }
});

test('a design that has no walls to pull says why', () => {
  const nowhere = { recipe: recipeOf(start), bounds: { min: [0, 0, 0], max: [1, 1, 1] } } as const;
  const gate = sizeHandles(withPreset(start, 'gatehouse-walls'), nowhere);
  expect(gate.handles).toHaveLength(0);
  expect(gate.reason).toContain('no room inside');
  // A keep without a room inside cannot be built against, but it is round and can be pulled.
  expect(sizeHandles(withPreset(start, 'castle-keep'), nowhere)).toMatchObject({ reason: null, handles: [{ id: 'width' }] });
  // Free walls stay where they are, and still can be built against.
  const round = withPreset(start, 'elenoria-house-round');
  expect(sizeHandles(round, nowhere)).toMatchObject({ handles: [], reason: null });
  expect(withPartAction(round, null, 'wing').part).not.toBeNull();
});

const COTTAGES = ['house-cottage', 'zuraldi-house-cottage'] as const;
/** A cottage with a wing, whatever its make. */
const winged = (design: string): { project: Project; part: string } => {
  const { project, part, message } = withPartAction(withPreset(start, design), null, 'wing');
  expect(message).toBeNull();
  return { project, part: part as string };
};

test.each(COTTAGES)('%s: a wing is pulled over a hundred samples, given up, undone, redone, saved and opened', (design) => {
  const { project, part } = winged(design);
  const store = new ProjectStore(project);
  const handle = sizeHandles(project, finishedOf(project), part).handles.find(({ id }) => id === 'depth') as SizeHandle;
  const was = JSON.stringify(project);
  let pulled = pullHandle(project, handle, handle.value);
  for (let step = 1; step <= 100; step += 1) pulled = pullHandle(project, handle, pulledTo(handle, step * 0.015));
  // Nothing hears of it, and nothing is changed, until it is let go.
  expect(JSON.stringify(project)).toBe(was);
  expect(pulled.value).toBeCloseTo(handle.value + 1.5, 5);
  store.update(pulled.project);
  store.undo();
  expect(store.project).toBe(project);
  expect(store.canUndo).toBe(false);
  store.redo();
  const opened = normalizeProject(JSON.parse(JSON.stringify(store.project)));
  expect(recipeOf(opened)).toEqual(recipeOf(store.project));
  expect(opened.edits.extensions[0]?.depth).toBeCloseTo(handle.value + 1.5, 5);
});

test.each(COTTAGES)('%s: a pull into something stops before it and names it', (design) => {
  const { project } = winged(design);
  const two = withPartAction(project, null, 'lean-to');
  const finished = finishedOf(two.project);
  for (const part of [project.edits.extensions[0]?.id as string, two.part as string]) {
    for (const handle of sizeHandles(two.project, finished, part).handles) {
      for (const metres of [-20, 20]) {
        const { project: after, value, conflict } = pullHandle(two.project, handle, pulledTo(handle, metres));
        expect(value).toBeGreaterThanOrEqual(handle.limits[0]);
        expect(value).toBeLessThanOrEqual(handle.limits[1]);
        if (pulledTo(handle, metres) !== value) expect(conflict, `${part} ${handle.id}`).toMatch(/\w+/u);
        // Where it stopped is a house that stands as it was asked for: nothing gives way behind the user's back.
        const again = pullHandle(after, sizeHandles(after, finished, part).handles.find(({ id }) => id === handle.id) as SizeHandle, value);
        expect(again.conflict, `${part} ${handle.id} at ${value}`).toBeNull();
        expect(again.value).toBeCloseTo(value, 5);
      }
    }
  }
});

test.each([['house-cottage', 'structure-wing'], ['house-cottage', null], ['zuraldi-house-cottage', 'cottage'], ['zuraldi-house-cottage', null]])('%s %s: the pulled side follows the finger, and the rest stands still', (design, own) => {
  const added = own ? null : winged(design);
  const project = added?.project ?? withPreset(start, design);
  const part = own ?? added?.part as string;
  const finished = finishedOf(project);
  for (const handle of sizeHandles(project, finished, part).handles) {
    const { project: after, value } = pullHandle(project, handle, pulledTo(handle, handle.id === 'ridge' ? 0.4 : 0.8));
    expect(value, handle.id).toBeGreaterThan(handle.value);
    const moved = sizeHandles(after, finished, part).handles;
    const now = moved.find(({ id }) => id === handle.id) as SizeHandle;
    const way = now.at.map((place, axis) => place - (handle.at[axis] as number));
    const along = way.reduce((sum, step, axis) => sum + step * (handle.axis[axis] as number), 0);
    expect(along, `${part} ${handle.id}`).toBeCloseTo(value - handle.value, 1);
    // Every other grip is where it was, but for the middle of a side that grew.
    const low = (outline: SizeHandle['outline']): number[] => [0, 2].map((axis) => Math.min(...outline.map((corner) => corner[axis] as number)));
    if (own && handle.id !== 'ridge') low(now.outline).forEach((place, axis) => expect(place, `${part} ${handle.id} far side`).toBeCloseTo(low(handle.outline)[axis] as number, 1));
  }
});

test('what is built on can be turned, raised and taken away, and says why not', () => {
  const { project, part } = winged('house-cottage');
  const raised = withPartAction(project, part, 'raise');
  expect(raised.project.edits.extensions[0]?.storeys).toBe(2);
  expect(withPartAction(project, part, 'turn').project.edits.extensions[0]?.side).not.toBe(project.edits.extensions[0]?.side);
  expect(recipeOf(withPartAction(project, part, 'remove').project)).toEqual(recipeOf(withPreset(start, 'house-cottage')));
  expect(withPartAction(project, 'house', 'remove').message).toContain('Only a wing');
  const zuraldi = winged('zuraldi-house-cottage');
  expect(withPartAction(zuraldi.project, zuraldi.part, 'raise').message).toContain('one storey');
  const tower = withPartAction(withPreset(start, HOUSE_PRESETS.find(({ id }) => createHouseRecipe(id).archetype === 'tower')?.id as string), null, 'wing');
  expect([tower.message, tower.project.edits.extensions.length]).toEqual([null, 1]);
  const gate = withPartAction(withPreset(start, HOUSE_PRESETS.find(({ id }) => createHouseRecipe(id).archetype === 'gatehouse')?.id as string), null, 'wing');
  expect(gate.message).toContain('no room inside');
});

test('paint kept under a number is carried over when a project is opened', () => {
  const old = { ...start, changes: { ...start.changes, width: 12, materialAreaOverrides: { 'window-3:wood': 'aged-timber' } } };
  const opened = normalizeProject(JSON.parse(JSON.stringify(old)));
  const names = Object.keys(recipeOf(opened).materialAreaOverrides);
  expect(names.some((name) => name.endsWith(':wood') && name.startsWith('structure-'))).toBe(true);
  expect(names.some((name) => name.startsWith('window-'))).toBe(false);
});

test('a roof is taken to the eaves, a wing to the corner, and Shift leaves both alone', () => {
  const finished = finishedOf(start);
  const { project, part } = withPartAction(start, 'house', 'lean-to');
  const handles = sizeHandles(project, finished, part as string).handles;
  const ridge = handles.find(({ id }) => id === 'ridge') as SizeHandle;
  const eaves = ridge.grip!.stops.find(({ label }) => label === 'under the eaves' || label === 'under the window')!;
  expect(eaves).toBeDefined();
  const near = eaves.value - 0.15 - ridge.value;
  expect(pulledTo(ridge, near, true)).toBe(eaves.value);
  expect(pulledTo(ridge, near)).not.toBe(eaves.value);
  const joined = pullHandle(project, ridge, eaves.value);
  expect(joined).toMatchObject({ value: eaves.value, conflict: null });
  expect(sizeText(ridge, joined.value)).toContain(eaves.label);
  // It is written down as it stands.
  expect(recipeOf(normalizeProject(JSON.parse(JSON.stringify(joined.project))))).toEqual(recipeOf(joined.project));
});

test('every stop on every kind of house can be built as it is offered', () => {
  for (const id of ['house-cottage', 'zuraldi-house-cottage', 'frostgard-inn-tavern']) {
    let project = withPreset(start, id);
    for (const kind of ['wing', 'lean-to', 'wing'] as const) project = withPartAction(project, null, kind).project;
    let offered = 0;
    for (const { kind, grips } of partsOf(project).parts) for (const grip of grips) for (const { value, line } of grip.stops) {
      offered += 1;
      expect(line.flat().every(Number.isFinite)).toBe(true);
      expect({ id, kind, measure: grip.measure, ...grip.pull(value) }).toMatchObject({ value, conflict: null });
    }
    expect(offered, id).toBeGreaterThan(3);
  }
});
