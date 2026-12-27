import { expect, test } from 'vitest';
import { FLAT_LAND, shapeLand } from '../../src/app/land';
import { cornersOf, planVillage, type Footprint } from '../../src/app/villageLayout';
import { normalizeProject, startProject, withPeople } from '../../src/app/Project';
import { LAB } from '../../src/config/labConfig';
import { ceilingOver, floorUnder, keepOut, type Obstacle } from '../../src/engine/walkGround';

const HOUSES: Footprint[] = [{ min: [-5, -3.5], max: [5, 4] }, { min: [-3, -5], max: [3, 5] }];
const CENTRE: Footprint = { min: [-3, -3], max: [3, 3] };
const PROPS: Footprint[] = [{ min: [-0.5, -0.5], max: [0.5, 0.5] }];

function village(seed: number, hills: number, spacing = 1) {
  const plan = planVillage({ houses: HOUSES, centre: CENTRE, props: PROPS, count: 20, spacing, propShare: 0.6, seed });
  const land = shapeLand({
    plan, hills, seed,
    houses: [{ footprint: CENTRE, placement: { design: 0, x: 0, z: 0, yaw: 0 } }, ...plan.houses.map((placement) => ({ footprint: HOUSES[placement.design] as Footprint, placement }))],
    props: plan.props.map((placement) => ({ footprint: PROPS[0] as Footprint, placement }))
  });
  return { plan, land };
}

test.each([[1, 1], [3, 1], [8, 0.6], [12, 2]])('seed %i, spacing %f: every house stands level, and they do not all stand equally high', (seed, spacing) => {
  const { plan, land } = village(seed, 1, spacing);
  const levels = plan.houses.map((placement) => {
    const level = land.at(placement.x, placement.z);
    for (const [x, z] of cornersOf(HOUSES[placement.design] as Footprint, placement, spacing < 1 ? -0.4 : 0)) expect(Math.abs(land.at(x, z) - level)).toBeLessThan(0.15);
    return level;
  });
  expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(1);
  expect(land.at(0, 0)).toBeCloseTo(0, 5);
});

test.each([1, 3, 8])('seed %i: streets never climb so steeply that a cart could not follow, nor lean across', (seed) => {
  const { plan, land } = village(seed, 1);
  for (const { points } of plan.streets) {
    points.slice(1).forEach(([x, z], index) => {
      const [px, pz] = points[index] as readonly [number, number];
      const run = Math.hypot(x - px, z - pz);
      expect(Math.abs(land.at(x, z) - land.at(px, pz)) / run).toBeLessThan(0.3);
    });
  }
});

test('no step in the ground is higher than a walker climbs', () => {
  const { plan, land } = village(3, 1);
  for (let x = -plan.radius; x < plan.radius; x += 0.9) for (let z = -plan.radius; z < plan.radius; z += 0.9) {
    expect(Math.abs(land.at(x, z) - land.at(x + 0.16, z))).toBeLessThan(0.3);
  }
});

test('the ground is asked for as it is drawn', () => {
  const { land } = village(3, 1);
  const { lines, heights } = land.grid!;
  const across = lines.length;
  for (const [column, row] of [[10, 90], [90, 91], [across - 2, 4]] as const) {
    const [x0, x1, z0, z1] = [lines[column]!, lines[column + 1]!, lines[row]!, lines[row + 1]!];
    const corner = row * across + column;
    expect(land.at(x0, z0)).toBeCloseTo(heights[corner]!, 5);
    // The two triangles of a square meet on this line.
    expect(land.at((x0 + x1) / 2, (z0 + z1) / 2)).toBeCloseTo((heights[corner + 1]! + heights[corner + across]!) / 2, 4);
  }
  expect(Number.isFinite(land.at(5000, -5000))).toBe(true);
});

test('the same village has the same ground, and none without hills', () => {
  expect(village(5, 0.7).land.grid).toEqual(village(5, 0.7).land.grid);
  expect(village(5, 0).land).toBe(FLAT_LAND);
});

test('a people brings its land, unless somebody set it by hand', () => {
  const start = startProject();
  expect(withPeople(start, 'stonehold').village.hills).toBe(LAB.peoples.stonehold.hills);
  expect(withPeople({ ...start, village: { ...start.village, hills: 0 } }, 'stonehold').village.hills).toBe(0);
  const { hills: _, ...old } = start.village;
  expect(normalizeProject({ village: { ...old, people: 'frostgard' } }).village.hills).toBe(LAB.peoples.frostgard.hills);
  for (const { hills } of Object.values(LAB.peoples)) expect(hills >= 0 && hills <= 1).toBe(true);
});

test('floors and ceilings of a house on a slope are as high as the house stands', () => {
  const walk: Obstacle['walk'] = {
    floorUnder: (_x, _z, top) => (top >= 0.3 ? 0.3 : null), ceilingOver: (_x, _z, bottom) => (bottom <= 2.8 ? 2.8 : null),
    keepOut: (x, z, foot) => [x, foot < 1 ? z + 1 : z], blocks: () => false, bytes: 0
  };
  const house: Obstacle = { walk, x: 0, y: 2, z: 0, yaw: 0, reach: 5 };
  expect(floorUnder([house], 1, 0, 2.5, 2)).toBeCloseTo(2.3);
  expect(floorUnder([house], 1, 0, 2.1, 2)).toBe(2);
  expect(floorUnder([house], 40, 0, 9, 1.4)).toBe(1.4);
  expect(ceilingOver([house], 1, 0, 3.3)).toBeCloseTo(4.8);
  expect(keepOut([house], 1, 0, 2, 0.3)).toEqual([1, 1]);
});
