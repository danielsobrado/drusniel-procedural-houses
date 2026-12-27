import { describe, expect, it } from 'vitest';
import { createHouseWalkMap } from '../../src/library/collision';
import {
  distanceToPaths, drawPath, drawWall, followCrossings, generateWall, moveWall, normalizePath, openWall, pathCrossings, pathLine, pinCrossing, restoreCrossing,
  shutCrossing, wallParts, wallsWithGates, type GroundPoint, type Wall, type WallPath, type WallPlan
} from '../../src/library/walls/index';

const at = (...points: [number, number][]): GroundPoint[] => points.map(([x, z]) => ({ x, z }));
const wall = (height = 4, id = 'wall-1', points = at([-10, 0], [10, 0])): Wall => drawWall(points, { id, shape: 'line', look: { height, top: 'flat' } }) as Wall;
const path = (points: GroundPoint[], width = 1.6, id = 'path-1'): WallPath => drawPath(points, { id, width, shape: points.length === 2 ? 'line' : 'freehand' }) as WallPath;
const across = (x: number, id = 'path-1'): WallPath => path(at([x, -5], [x, 5]), 1.6, id);
const states = ({ walls, paths }: WallPlan): string[] => pathCrossings(walls, paths).map(({ state, reason }) => reason ?? state);
/** Goes over the wall at -6, at 0 and at 6. */
const winding = path(at([-6, -4], [-6, 4], [0, 4], [0, -4], [6, -4], [6, 4]));

describe('gates of paths', () => {
  it('cuts an arch that a walker gets through', () => {
    const crossings = pathCrossings([wall()], [across(3)]);
    expect(crossings).toHaveLength(1);
    expect(crossings[0]).toMatchObject({ state: 'open', opening: { profile: 'round', sill: 0, height: 2.8 } });
    expect(crossings[0]!.along).toBeCloseTo(13, 1);
    const [built] = wallsWithGates([wall()], crossings);
    const mesh = generateWall(built as Wall, { level: 'far' });
    const walk = createHouseWalkMap({ ...wallParts(mesh), bounds: mesh.bounds });
    expect(walk.keepOut(3, 0, 0, 0.3)[1]).toBeCloseTo(0, 2);
    expect(walk.keepOut(3, 0.5, 0, 0.3)[1]).toBeCloseTo(0.5, 2);
    expect(walk.keepOut(-3, 0.5, 0, 0.3)[1]).toBeGreaterThan(0.6);
  });

  it.each(['flat', 'irregular', 'crenellated', 'ruined'] as const)('opens a low wall to the sky, and nothing of a %s top hangs in the gap', (top) => {
    const low = drawWall(at([-10, 0], [10, 0]), { id: 'wall-1', shape: 'line', look: { height: 1.8, top } }) as Wall;
    const [crossing] = pathCrossings([low], [across(0)]);
    expect(crossing).toMatchObject({ state: 'open', opening: { profile: 'flat', dressed: false } });
    const mesh = generateWall(wallsWithGates([low], [crossing!])[0] as Wall, { level: 'near' });
    let highest = 0;
    for (const { positions } of wallParts(mesh).parts) for (let i = 0; i < positions.length; i += 3) if (Math.abs(positions[i]!) < 0.8) highest = Math.max(highest, positions[i + 1]!);
    expect(highest).toBeLessThan(0.3);
  });

  it('is wider where the path comes at a slant, and says why none fits', () => {
    const one = (line: WallPath, over = wall()): string | number => {
      const [crossing] = pathCrossings([over], [line]);
      return crossing?.reason ?? crossing?.opening?.width ?? 'none';
    };
    expect(one(across(0))).toBeCloseTo(1.82, 2);
    expect(one(path(at([-3, -3], [3, 3])))).toBeCloseTo(1.6 * Math.SQRT2 + 0.22, 1);
    expect(one(path(at([-5, -1], [5, 1])))).toBe('slant');
    expect(one(path(at([-6, -4], [6, 4]), 3))).toBe('wide');
    expect(one(across(9.5))).toBe('end');
    expect(one(across(0), wall(0.55))).toBe('height');
    expect(one(path(at([0, -5], [0, 0.1])))).not.toBe('touch');
    expect(one(path(at([0, -5], [0, -0.2])))).toBe('touch');
    expect(one(path(at([0, -5], [0, -2])))).toBe('none');
  });

  it('lets openings made by hand win', () => {
    const own = openWall(wall(), { x: 0, z: 0 }, { kind: 'gate' });
    expect(pathCrossings([own], [across(0.4)])[0]).toMatchObject({ state: 'own', opening: { id: own.features[0]!.id } });
    expect(wallsWithGates([own], pathCrossings([own], [across(0.4)]))[0]).toBe(own);
    expect(states({ walls: [own], paths: [across(2)] })).toEqual(['taken']);
    const window = openWall(wall(), { x: 0, z: 0, y: 2 }, { kind: 'window' });
    expect(states({ walls: [window], paths: [across(0)] })).toEqual(['taken']);
    expect(states({ walls: [wall()], paths: [across(0), across(0.2, 'path-2')] })).toEqual(['open', 'own']);
  });

  it('keeps, walls up and restores a gate', () => {
    const plan: WallPlan = { walls: [wall()], paths: [winding] };
    expect(states(plan)).toEqual(['open', 'open', 'open']);
    const middle = pathCrossings(plan.walls, plan.paths)[1]!;
    const pinned = pinCrossing(plan, middle);
    expect(states(pinned)).toEqual(['open', 'pinned', 'open']);
    // The path goes; only what was kept stays.
    expect(pinned.walls[0]!.features).toHaveLength(1);
    expect(wallsWithGates(pinned.walls, pathCrossings(pinned.walls, []))[0]!.features).toHaveLength(1);
    const kept = pathCrossings(pinned.walls, pinned.paths)[1]!;
    const back = restoreCrossing(pinned, kept);
    expect(states(back)).toEqual(['open', 'open', 'open']);
    expect(back.walls[0]!.features).toHaveLength(0);
    const shut = shutCrossing(pinned, kept);
    expect(states(shut)).toEqual(['open', 'shut', 'open']);
    expect(states(restoreCrossing(shut, pathCrossings(shut.walls, shut.paths)[1]!))).toEqual(['open', 'open', 'open']);
  });

  it('keeps a decision with its crossing when others come, go or move', () => {
    const plan: WallPlan = { walls: [wall()], paths: [path(at([0, -4], [0, 4], [6, 4], [6, -4]))] };
    const shut = shutCrossing(plan, pathCrossings(plan.walls, plan.paths)[0]!);
    expect(states(shut)).toEqual(['shut', 'open']);
    const redraw = (next: WallPath): WallPlan => followCrossings(shut, { walls: shut.walls, paths: [{ ...next, shut: shut.paths[0]!.shut }] });
    // One more before it, and it moved two metres.
    expect(states(redraw(path(at([-6, 4], [-6, -4], [2, -4], [2, 4], [6, 4], [6, -4]))))).toEqual(['open', 'shut', 'open']);
    // It went away: the neighbour does not inherit it.
    const gone = redraw(path(at([3, 4], [6, 4], [6, -4])));
    expect(states(gone)).toEqual(['open']);
    expect(gone.paths[0]!.shut).toEqual([]);
    // The wall moves under the path.
    const moved = followCrossings(shut, { ...shut, walls: [moveWall(shut.walls[0]!, 3, 0)] });
    expect(states(moved)).toEqual(['shut', 'open']);
    expect(followCrossings(shut, { ...shut, walls: [] }).paths[0]!.shut).toEqual([]);
    expect(followCrossings(shut, shut)).toBe(shut);
  });

  it('goes into a ring and out again', () => {
    const ring = drawWall(at([0, 0], [6, 0]), { id: 'wall-1', shape: 'circle', look: { height: 3 } }) as Wall;
    const paths = [path(at([-9, 0.5], [9, 0.5]))];
    expect(states({ walls: [ring], paths })).toEqual(['open', 'open']);
  });

  it('gives the same walls as long as nothing changes', () => {
    const [walls, paths] = [[wall()], [across(1)]];
    const first = wallsWithGates(walls, pathCrossings(walls, paths));
    expect(wallsWithGates(walls, pathCrossings(walls, paths))[0]).toBe(first[0]);
    expect(first[0]).not.toBe(walls[0]);
  });

  it('survives a file, and knows how far it is away', () => {
    const line = { ...winding, shut: [{ wall: 'wall-1', along: 4 }] };
    const again = normalizePath(JSON.parse(JSON.stringify(line)));
    expect(again).toEqual(line);
    expect(pathLine(again).path.anchors).toEqual(line.line.anchors);
    expect(() => normalizePath({ id: 'path-1' })).toThrow();
    const away = distanceToPaths([across(0)]);
    expect(away(0, 0)).toBeCloseTo(-0.8, 2);
    expect(away(3, 0)).toBeCloseTo(2.2, 2);
    expect(distanceToPaths([])(0, 0)).toBe(Infinity);
  });
});
