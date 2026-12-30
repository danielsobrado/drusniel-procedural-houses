import { expect, test } from 'vitest';
import { isAltered, recipeOf, resetHouse, startProject, withPreset, type Project } from '../../src/app/Project';
import { isPainted, paintAll, paintFace, partOf, surfacesOf, titleOf, type Surface } from '../../src/app/surfaces';
import { addExtension, generateHouse } from '../../src/library/index';
import { materialOptions } from '../../src/ui/materialOptions';

const built = (project: Project): Surface[] => surfacesOf(generateHouse(recipeOf(project), { components: true }).parts);
const withWing = (preset: string): Project => {
  const project = withPreset(startProject(), preset);
  return { ...project, edits: addExtension(recipeOf(project), project.edits, 'wing').edits };
};
const find = (surfaces: readonly Surface[], id: string): Surface => surfaces.find((surface) => surface.id === id) as Surface;

test.each([
  ['Wing 1 roof · roof', 'Wing 1 · Roof'], ['Cottage · roof', 'Cottage · Roof'], ['Roof · roof', 'Roof'], ['Upper storey woodwork · wood', 'Upper storey · Woodwork'],
  ['Ground storey · back wall · walls', 'Ground storey · back wall'], ['Ground storey · back wall · stone', 'Ground storey · back wall · Stone'], ['Window 2 · recess', 'Window 2 · Recess']
])('%s is called %s', (label, title) => expect(titleOf({ label })).toBe(title));

test.each(['house-cottage', 'zuraldi-house-cottage'])('every surface of %s has one name and belongs to the part it stands on', (preset) => {
  const project = withWing(preset);
  const surfaces = built(project);
  const roof = surfaces.find(({ id }) => id.startsWith('wing-1') && id.endsWith(':roof')) as Surface;
  expect(titleOf(roof)).toBe('Wing 1 · Roof');
  expect(partOf(project, roof)).toBe('wing-1');
  expect(new Set(surfaces.map(({ id }) => id)).size).toBe(surfaces.length);
});

test.each([['house-cottage', 'structure-upper:mortar'], ['zuraldi-house-cottage', 'cottage:walls']])('one wall of %s is painted, then all of them, and the design comes back', (preset, id) => {
  const project = withWing(preset);
  const before = built(project);
  const wall = find(before, id);
  const [first, second] = materialOptions(wall.family, recipeOf(project)).filter((option) => option.id !== wall.preset).map((option) => option.id) as [string, string];

  const one = paintFace(project, wall, first);
  const after = built(one);
  expect(find(after, id).preset).toBe(first);
  expect([isPainted(project, wall), isPainted(one, wall)]).toEqual([false, true]);
  expect(find(after, before.find(({ id: other }) => other.startsWith('wing-1') && other.endsWith('roof'))?.id as string)).toEqual(before.find(({ id: other }) => other.startsWith('wing-1') && other.endsWith('roof')));
  expect(built(paintFace(one, wall, null))).toEqual(before);

  const all = paintAll(one, after, wall.family, second);
  const walls = built(all).filter(({ family }) => family === wall.family);
  expect(walls.length).toBeGreaterThan(1);
  expect(new Set(walls.map(({ preset: now }) => now))).toEqual(new Set([second]));
  expect(built(paintAll(all, after, wall.family, null))).toEqual(before);
}, 30_000);

test('a house goes back to its design and stays in its light', () => {
  const start = startProject();
  expect(isAltered(start)).toBe(false);
  const changed = { ...withWing(start.preset), scene: { ...start.scene, fog: 0.8 } };
  expect(isAltered(changed)).toBe(true);
  expect(resetHouse(changed)).toEqual({ ...start, scene: changed.scene });
});
