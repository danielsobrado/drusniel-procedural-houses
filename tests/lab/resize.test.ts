import { expect, test } from 'vitest';
import { isFreeForm, normalizeProject, recipeOf, startProject, withPreset, type Project } from '../../src/app/Project';
import { ProjectStore } from '../../src/app/ProjectStore';
import { pulledTo, sizeHandles, sizeText, withSize, type Finished, type SizeHandle } from '../../src/app/resize';
import { generateHouse } from '../../src/library/index';
import { HOUSE_PRESETS } from '../../src/library/presets';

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

test('a design of several volumes says why it has no grips', () => {
  const { id } = HOUSE_PRESETS.find((preset) => isFreeForm(withPreset(start, preset.id))) as { id: string };
  const { handles, reason } = sizeHandles(withPreset(start, id), { recipe: recipeOf(start), bounds: { min: [0, 0, 0], max: [1, 1, 1] } });
  expect(handles).toHaveLength(0);
  expect(reason).toContain('several volumes');
});

test('paint kept under a number is carried over when a project is opened', () => {
  const old = { ...start, changes: { ...start.changes, width: 12, materialAreaOverrides: { 'window-3:wood': 'aged-timber' } } };
  const opened = normalizeProject(JSON.parse(JSON.stringify(old)));
  const names = Object.keys(recipeOf(opened).materialAreaOverrides);
  expect(names.some((name) => name.endsWith(':wood') && name.startsWith('structure-'))).toBe(true);
  expect(names.some((name) => name.startsWith('window-'))).toBe(false);
});
