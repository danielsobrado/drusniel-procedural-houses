import { expect, test } from 'vitest';
import { normalizeProject, startProject, type Project } from '../../src/app/Project';
import { createShareLink, readShareLink } from '../../src/app/ShareLink';
import { nextWallId, wallsOfExample } from '../../src/app/walls';
import { LAB } from '../../src/config/labConfig';
import { wallCrossesItself } from '../../src/library/walls/index';
import { wallGroups } from '../../src/ui/wallParameters';

const withExample = (id: string): Project => {
  const example = LAB.walls.examples.find((entry) => entry.id === id);
  if (!example) throw new Error(`No example ${id}.`);
  return { ...startProject(), mode: 'walls', walls: wallsOfExample(example) };
};

test('every example can be built, with all of its openings', () => {
  for (const example of LAB.walls.examples) {
    const { list } = wallsOfExample(example);
    expect(list.map(({ features }) => features.length), example.label).toEqual(example.walls.map(({ openings }) => openings.length));
    expect(list.some(wallCrossesItself), example.label).toBe(false);
    expect(new Set(list.map(({ id }) => id)).size).toBe(list.length);
  }
});

test('a link brings walls back', async () => {
  const project = withExample('courtyard');
  const link = await createShareLink('https://example.test/lab/', project);
  expect(link.length).toBeLessThan(6000);
  expect(await readShareLink(new URL(link).hash)).toEqual(project);
});

test('older projects get the first example, and bad looks fall back', () => {
  const { walls: _walls, ...older } = startProject();
  expect(normalizeProject(older).walls.list).toHaveLength(1);
  const { next } = normalizeProject({ ...older, walls: { list: [], next: { style: 'gold', height: 900, top: 'spikes' } } }).walls;
  expect(next).toEqual({ ...LAB.walls.look, height: next.height });
  expect(next.height).toBeLessThan(900);
});

test('controls change the selected wall and the next one, or only the next one', () => {
  const project = withExample('courtyard');
  const height = (selected: string | null) => {
    const control = wallGroups(project, selected).flatMap(({ controls }) => controls).find(({ id }) => id === 'wall-height');
    if (control?.type !== 'range') throw new Error('No height.');
    return control;
  };
  const one = height('wall-2').write(project, 5).walls;
  expect(one.next.height).toBe(5);
  expect(one.list.map((wall, index) => wall === project.walls.list[index])).toEqual([true, false, true, true]);
  expect(height(null).write(project, 5).walls.list).toEqual(project.walls.list);
  expect(nextWallId(project.walls.list)).toBe('wall-5');
});
