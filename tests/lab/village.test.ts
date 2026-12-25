import { expect, test } from 'vitest';
import { cornersOf, distanceToLine, outlinesMeet, planVillage, type Footprint } from '../../src/app/villageLayout';

const HOUSES: Footprint[] = [
  { min: [-5, -3.5], max: [5, 4] },
  { min: [-3, -5], max: [3, 5] },
  { min: [-7, -4], max: [6, 6] }
];
const PROPS: Footprint[] = [{ min: [-0.5, -0.5], max: [0.5, 0.5] }];
const order = (count: number, seed: number) =>
  ({ houses: HOUSES, centre: { min: [-3, -3], max: [3, 3] } as Footprint, props: PROPS, count, spacing: 1, propShare: 0.6, seed });

test.each([[4, 1], [16, 3], [16, 8], [40, 5]])('%i houses with seed %i all find a place of their own', (count, seed) => {
  const plan = planVillage(order(count, seed));
  expect(plan.houses).toHaveLength(count);
  const outlines = plan.houses.map((house) => cornersOf(HOUSES[house.design] as Footprint, house));
  outlines.forEach((outline, i) => {
    outlines.slice(i + 1).forEach((other) => expect(outlinesMeet(outline, other)).toBe(false));
    for (const [x, z] of outline) {
      expect(Math.hypot(x, z)).toBeGreaterThan(plan.plaza - 0.01);
      for (const { points, width } of plan.streets) expect(distanceToLine(points, x, z)).toBeGreaterThan(width / 2 - 0.01);
    }
  });
});

test('houses turn their fronts to the street', () => {
  const plan = planVillage(order(16, 3));
  for (const { x, z, yaw } of plan.houses) {
    const near = (reach: number): number =>
      Math.min(...plan.streets.map(({ points }) => distanceToLine(points, x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach)));
    expect(near(3)).toBeLessThan(near(-3));
  }
});

test('the same seed gives the same village', () => {
  expect(planVillage(order(12, 9))).toEqual(planVillage(order(12, 9)));
  expect(planVillage(order(12, 9))).not.toEqual(planVillage(order(12, 10)));
});
