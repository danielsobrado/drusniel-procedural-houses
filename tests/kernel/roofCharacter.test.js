import { expect, test } from 'vitest';
import { roofCourses } from '../../src/kernel/workshop/village/RoofCourses.js';
import { repairField, ridgeCrest } from '../../src/kernel/craft/RoofCharacter.js';
import { ShapeMesh } from '../../src/kernel/workshop/shapes/ShapeMesh.js';
import { windowHarvest } from '../../src/kernel/workshop/shapes/WindowHarvest.js';

const recipe = { seed: 7, detail: 2 };
const start = [0, 4, 0], end = [3, 4, 4];

test('one crest fits a rotated ridge, avoids a buried end and stays within 84 triangles', () => {
  const mesh = new ShapeMesh();
  ridgeCrest(mesh, recipe, 'gable', start, end, ([p]) => p[0] < 1);
  expect(mesh.positions.length / 9).toBeLessThanOrEqual(84);
  expect(mesh.positions.length).toBeGreaterThan(0);
  expect(mesh.positions.every(Number.isFinite)).toBe(true);
  expect(mesh.geometry().boundingBox.min.x).toBeGreaterThan(2.5);
  const replay = new ShapeMesh();
  ridgeCrest(replay, recipe, 'gable', start, end, ([p]) => p[0] < 1);
  expect(mesh.positions).toEqual(replay.positions);
});

test('short, occluded and distant ridges skip the crest', () => {
  const mesh = new ShapeMesh();
  ridgeCrest(mesh, recipe, 'hip', start, [0.3, 4, 0]);
  ridgeCrest(mesh, recipe, 'hip', start, end, () => true);
  ridgeCrest(mesh, { ...recipe, detail: 1 }, 'hip', start, end);
  expect(mesh.geometry()).toBeNull();
});

test('neighbouring tiles share repairs while new and distant roofs skip them', () => {
  const old = repairField(recipe, 'west', 1);
  const clean = repairField(recipe, 'west', 0);
  const plain = repairField({ ...recipe, detail: 1 }, 'west', 1);
  const cells = Array.from({ length: 80 }, (_, i) => i * 1.18 + 0.1);
  expect(cells.some(x => old(x, 0) > 0)).toBe(true);
  for (const x of cells) {
    expect(clean(x, 0)).toBe(0);
    expect(plain(x, 0)).toBe(0);
    expect(old(x, 0)).toBe(old(x + 0.2, 1));
  }
});

test('kitchen harvest is selective and clears low or narrow planters', () => {
  const surface = { point: (x, y, z) => [x, y, z] };
  const build = options => {
    const mesh = new ShapeMesh();
    windowHarvest(mesh, surface, { ...recipe, id: 'wall', opening: { id: 1 }, a: 0, width: 1,
      top: 1, offset: 0.3, ...options });
    expect(mesh.positions.length / 9).toBeLessThanOrEqual(72);
    return mesh.positions.length;
  };
  const count = variant => Array.from({ length: 32 }, (_, seed) => build({ seed, variant })).filter(Boolean).length;
  expect(count('tavern')).toBeGreaterThan(count('home'));
  expect(count('tavern')).toBeLessThan(32);
  expect(build({ width: 0.25 })).toBe(0);
  expect(build({ top: 0.1 })).toBe(0);
});

test('courses include staggered end pieces and respect both budgets', () => {
  const faces = [() => 9, () => 9, r => r * 6, r => r * 6].map(span => ({ span }));
  for (const used of [0, 900, 1210, 1770, 1800]) {
    const layout = roofCourses(faces, 7, used);
    if (!layout) {
      expect(used).toBeGreaterThan(1210);
      continue;
    }
    let actual = 0;
    for (const face of faces) for (let row = 0; row < layout.rows; row++) {
      const count = Math.max(1, Math.round(face.span((row + 0.5) / layout.rows) / layout.width));
      actual++;
      for (let j = row % 2 ? 0.5 : 1; j < count - 0.25; j++) actual++;
    }
    expect(actual).toBe(layout.total);
    expect(actual).toBeLessThanOrEqual(Math.min(900, 1800 - used));
  }
});
