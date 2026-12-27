import { expect, test } from 'vitest';
import { normalizeProject, startProject, type Project } from '../../src/app/Project';
import { createShareLink, readShareLink } from '../../src/app/ShareLink';
import { pathAt, tracePath } from '../../src/app/pathStroke';
import { builtWalls, crossingsOf, nextWallId, wallsOfExample } from '../../src/app/walls';
import { LAB } from '../../src/config/labConfig';
import { wallCrossesItself, type WallPath } from '../../src/library/walls/index';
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

test('paths go with a project, and their gates only into what is built', async () => {
  const project = withExample('ways');
  const states = crossingsOf(project.walls).map(({ state }) => state);
  expect(states).toEqual(['open', 'open']);
  expect(project.walls.list.every(({ features }) => features.length === 0)).toBe(true);
  expect(builtWalls(project.walls).map(({ features }) => features.length)).toEqual([1, 1]);
  const link = await createShareLink('https://example.test/lab/', project);
  expect(await readShareLink(new URL(link).hash)).toEqual(project);
  // A project from before there were paths.
  const { paths: _paths, ...older } = project.walls;
  expect(normalizeProject({ ...project, walls: older }).walls).toEqual({ ...project.walls, paths: [] });
});

test('ends of a path go to a door or another path, unless told not to', () => {
  const doors = [{ x: 0, z: 1, outX: 0, outZ: 1 }];
  const options = { id: 'path-1', shape: 'freehand', width: 1.6, doors, others: [], reach: 0.8 } as const;
  const stroke = [[8, 9], [5, 7], [2, 4], [0.4, 1.4]].map(([x, z]) => ({ x: x!, z: z! }));
  const ends = (path: WallPath | null) => [path!.line.anchors[0]!.position, path!.line.anchors.at(-1)!.position];
  expect(ends(tracePath(stroke, options))).toEqual([[8, 9], [0, 1.3]]);
  expect(ends(tracePath([...stroke].reverse(), options))).toEqual([[0, 1.3], [8, 9]]);
  expect(ends(tracePath(stroke, { ...options, reach: 0 }))).toEqual([[8, 9], [0.4, 1.4]]);
  const road = tracePath([{ x: -20, z: 9.5 }, { x: 20, z: 9.5 }], { ...options, shape: 'line' }) as WallPath;
  const [start] = ends(tracePath(stroke, { ...options, id: 'path-2', others: [road] }));
  expect(start![0]).toBeCloseTo(8, 0);
  expect(start![1]).toBeCloseTo(9.5, 2);
  expect(tracePath(stroke.slice(0, 1), options)).toBeNull();
  expect(pathAt([road], { x: 3, z: 10 }, 0.1)?.id).toBe('path-1');
  expect(pathAt([road], { x: 3, z: 12 }, 0.1)).toBeNull();
});
