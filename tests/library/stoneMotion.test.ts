import { expect, it } from 'vitest';
import { STONE_TRAVEL } from '../../src/kernel/construction/render/stoneMotion.js';
import { createWallObject } from '../../src/library/three/index';
import { knocks, planWays, posesAt, stillWays } from '../../src/library/three/stoneMotion';
import { drawWall, generateWall, withWallLook, WALL_STYLES, type Wall } from '../../src/library/walls/index';
import { findStones, type PartStones } from '../../src/library/walls/stones';

const line = (length: number, style = WALL_STYLES[0]!.id): Wall => withWallLook(drawWall([{ x: 0, z: 0 }, { x: length, z: 0 }], { id: 'one', shape: 'line' }) as Wall, { style });
const at = (...centres: number[]): PartStones => ({ of: new Uint16Array(0), centres: Float32Array.from(centres), heights: new Float32Array(centres.length / 3) });
const never = (): number => 0;

it('tells stones apart by what no triangle joins', () => {
  const two = findStones(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0), [0, 1, 2, 3, 4, 5]);
  expect([...two!.of]).toEqual([0, 0, 0, 1, 1, 1]);
  expect([...two!.centres]).toEqual([0.5, 0.5, 0, 5.5, 0.5, 0]);
});

it.each(WALL_STYLES.map(({ id }) => id))('knows nearly every stone of %s', (style) => {
  const mesh = generateWall(line(5, style));
  const found = mesh.pieces.flatMap(({ parts }) => parts ?? []).reduce((sum, { stones }) => sum + (stones ? stones.centres.length / 3 : 0), 0);
  expect(found / mesh.stats.stones).toBeGreaterThan(0.85);
  expect(found / mesh.stats.stones).toBeLessThan(1.2);
});

it('sends a stone from where it lay, leaves one that stays, and lets a new one drop in', () => {
  const before = posesAt(stillWays(at(0, 0, 0, 2, 0, 0)), 0);
  const ways = planWays(at(0.2, 0, 0, 2, 0, 0, 9, 0, 0), before, never);
  const start = posesAt(ways, 0);
  expect(start[0]!.x).toBeCloseTo(0);
  expect(ways.wait[1]).toBe(-1);
  expect(start[2]!.scale).toBeLessThan(0.1);
  expect(start[2]!.y).toBeGreaterThan(0.1);
  const end = posesAt(ways, ways.end);
  end.forEach(({ x, scale }, i) => {
    expect(x).toBeCloseTo([0.2, 2, 9][i]!);
    expect(scale).toBeCloseTo(1);
  });
  expect(knocks(ways, 0, ways.end)).toBe(4);
});

it('keeps a wall closed where its courses are laid anew', () => {
  const ways = planWays(at(0, 0, 0, 0.3, 0.1, 0), posesAt(stillWays(at(0, 0, 0)), 0), never);
  expect(posesAt(ways, 0).every(({ scale }) => scale > 0.85)).toBe(true);
});

it('goes on from where a stone is seen when the wall changes again on the way', () => {
  const first = planWays(at(0.3, 0, 0), posesAt(stillWays(at(0, 0, 0)), 0), never);
  const [seen] = posesAt(first, STONE_TRAVEL / 3);
  const [next] = posesAt(planWays(at(0.4, 0, 0), [seen!], never), 0);
  expect(next!.x).toBeCloseTo(seen!.x);
});

it('is still when it was not asked to move, and comes to rest when it was', () => {
  const wall = line(6);
  const still = createWallObject(wall, generateWall(wall));
  expect(still.advance(0.01)).toEqual({ knocks: 0, moving: false });
  const object = createWallObject(wall, generateWall(wall), { moving: true });
  expect(object.advance(0.01).moving).toBe(true);
  let stones = 0;
  let time = 0;
  for (let step = object.advance(0.016); step.moving; step = object.advance(0.016)) {
    stones += step.knocks;
    time += 0.016;
  }
  expect(stones).toBeGreaterThan(20);
  expect(time).toBeLessThan(0.8);
  const longer = line(6.4);
  object.update(longer, generateWall(longer, { known: object.known() }));
  let again = 0;
  for (let step = object.advance(0.016); step.moving; step = object.advance(0.016)) again += step.knocks;
  expect(again).toBeGreaterThan(0);
  still.dispose();
  object.dispose();
});
