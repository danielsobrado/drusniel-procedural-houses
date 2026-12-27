import { CULTURE_IDS } from '@drusniel/procedural-npc';
import { STONE_FORM_IDS } from '@drusniel/procedural-stone';
import { isPlantId, isTreeId } from '@drusniel/procedural-valleys';
import { SURFACE_PRESET_IDS } from 'procedural-texture-lab/surface';
import { expect, test } from 'vitest';
import { LAB } from '../../src/config/labConfig';
import { distanceToLine, planVillage } from '../../src/app/villageLayout';
import { meetings, roundTrip, wildPlaces } from '../routes';

const house = { min: [-4, -3], max: [4, 3] } as const;
const plan = planVillage({ houses: [house], centre: house, props: [], count: 12, spacing: 1, propShare: 0, seed: 5 });
const away = (x: number, z: number): number => Math.min(...[{ x: 0, z: 0 }, ...plan.houses].map((one) => Math.hypot(one.x - x, one.z - z) - 5));
const toStreet = (x: number, z: number): number => Math.min(...plan.streets.map(({ points }) => distanceToLine(points, x, z)));

test('every town names things that the other libraries have', () => {
  for (const [id, town] of Object.entries(LAB.towns)) {
    expect(CULTURE_IDS, id).toContain(town.culture);
    for (const tree of town.trees) expect(isTreeId(tree), `${id}: ${tree}`).toBe(true);
    for (const plant of town.plants) expect(isPlantId(plant) || isTreeId(plant), `${id}: ${plant}`).toBe(true);
    for (const surface of [town.earth, town.paving, town.rocks.surface]) expect(SURFACE_PRESET_IDS, id).toContain(surface);
    for (const shape of town.rocks.shapes) expect(STONE_FORM_IDS, id).toContain(shape);
    expect(LAB.grounds, id).toHaveProperty(town.land);
  }
  expect(Object.keys(LAB.towns)).toEqual(Object.keys(LAB.peoples));
});

test('people keep to the streets and the plaza, and never jump', () => {
  for (let from = 0; from < plan.streets.length; from += 1) {
    for (let to = 0; to < plan.streets.length; to += 1) {
      const way = roundTrip(plan, from, to, 0.7);
      way.forEach(([x, z], index) => {
        expect(Math.hypot(x, z) < plan.plaza || toStreet(x, z) < 2).toBe(true);
        const [px, pz] = way[index - 1] ?? [x, z];
        expect(Math.hypot(x - px, z - pz)).toBeLessThan(7);
      });
    }
  }
});

test('those who meet stand clear of walls, and trees clear of streets and houses', () => {
  const standing = meetings(plan, 12, 3, away);
  expect(standing.length).toBeGreaterThan(5);
  for (const { x, z } of standing) expect(away(x, z)).toBeGreaterThan(0.7);
  const woods = wildPlaces(plan, 60, 3, 5, 40, away, toStreet);
  expect(woods.length).toBeGreaterThan(40);
  for (const [x, z] of woods) {
    expect(away(x, z)).toBeGreaterThanOrEqual(5);
    expect(toStreet(x, z)).toBeGreaterThan(4);
  }
  expect(wildPlaces(plan, 60, 3, 5, 40, away, toStreet)).toEqual(woods);
});
