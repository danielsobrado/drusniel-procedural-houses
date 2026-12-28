import { describe, expect, it } from 'vitest';
import { LAB } from '../../src/config/labConfig';
import { landOf, normalizeWalls, wallsOfExample, wallsOnStage } from '../../src/app/walls';
import { drawPath, drawTerrace, footOnTerraces, drawWall, raiseTerrace, terraceHeight, terraceLand, terraceSteps, type Terrace } from '../../src/library/walls';

const ring = (r: number) => Array.from({ length: 20 }, (_, i) => ({ x: r * Math.cos((i / 20) * Math.PI * 2), z: r * Math.sin((i / 20) * Math.PI * 2) }));
const terrace = (r = 8, height = 1.8, id = 'terrace-1'): Terrace => drawTerrace(ring(r), { id, height })!;
const path = () => drawPath([{ x: 0, z: 20 }, { x: 0.3, z: 10 }, { x: 0, z: 0 }], { id: 'path-1', width: 1.6 })!;

describe('raised ground', () => {
  it('closes an edge that was left open, and refuses one that is too small', () => {
    expect(terrace().path.closed).toBe(true);
    expect(drawTerrace(ring(0.6), { id: 't', height: 1 })).toBeNull();
  });
  it('is as high as it was made, and the plain stays where it is', () => {
    const list = [terrace()];
    expect(terraceHeight(list, { x: 1, z: 1 })).toBe(1.8);
    expect(terraceHeight(list, { x: 12, z: 0 })).toBe(0);
    expect(terraceHeight([raiseTerrace(list[0]!, 1)], { x: 0, z: 0 })).toBeCloseTo(2.8);
  });
  it('is climbed by steps that nobody has to jump', () => {
    const land = terraceLand([terrace()], [path()]);
    let before = 0;
    for (let z = 20; z > 0; z -= 0.02) {
      const at = land(0.2, z);
      expect(Math.abs(at - before)).toBeLessThan(0.25);
      before = at;
    }
    expect(before).toBe(1.8);
  });
  it('counts the steps from the ground they start on', () => {
    const [low, high] = [terrace(14, 1, 'terrace-1'), terrace(7, 1.9, 'terrace-2')];
    const upper = terraceSteps([low, high], [drawPath([{ x: 0, z: 12 }, { x: 0, z: 0 }], { id: 'path-1', width: 1.6 })!]);
    expect(upper.every(({ ground, top }) => ground === 1 && top > 1 && top < 1.9)).toBe(true);
    expect(upper).toHaveLength(4);
  });
  it('gives the same steps for the same lists', () => {
    const [terraces, paths] = [[terrace()], [path()]];
    expect(terraceSteps(terraces, paths)).toBe(terraceSteps(terraces, paths));
  });
  it('carries a wall only where all of it stands on it', () => {
    const wall = (from: number, to: number) => drawWall([{ x: from, z: 0 }, { x: to, z: 0 }], { id: 'wall-1', shape: 'line' })!;
    expect(footOnTerraces([terrace()], wall(-3, 3))).toBe(1.8);
    expect(footOnTerraces([terrace()], wall(-3, 14))).toBe(0);
  });
  it('is kept with the project, and older projects have none', () => {
    const walls = wallsOfExample(LAB.walls.examples.find(({ id }) => id === 'hill')!);
    expect(normalizeWalls(JSON.parse(JSON.stringify(walls))).terraces).toHaveLength(2);
    const { terraces: _, ...older } = walls;
    expect(normalizeWalls(older).terraces).toEqual([]);
    expect(wallsOnStage(walls).length).toBeGreaterThan(8);
    expect(landOf(normalizeWalls(older)).at(0, 0)).toBe(0);
  });
});
