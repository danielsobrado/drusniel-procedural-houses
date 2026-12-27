import { describe, expect, test } from 'vitest';
import { createHouseRecipe } from '../../src/library/presets';
import { generateHouse, type HouseMesh } from '../../src/library/index';
import { findEaves } from '../../src/library/eaves';
import { createHouseWeather } from '../../src/library/three/index';
import { createIcicles } from '../../src/library/three/icicles';

type Point = readonly [number, number, number];

/** A roof of two slopes along X: ridge at 5 m, eaves at 3 m, 2 m to either side. */
function gable(shift = 0): Parameters<typeof findEaves>[0] {
  const [a, b, c, d, e, f] = [[-4, 3, -2], [4, 3, -2], [-4, 5, 0], [4, 5, 0], [-4, 3, 2], [4, 3, 2]] as [Point, Point, Point, Point, Point, Point];
  const positions = new Float32Array([a, b, c, d, e, f].flatMap(([x, y, z]) => [x, y + shift, z]));
  return [{ slot: 'roof', preset: null, region: null, component: null, positions, normals: new Float32Array(18), uvs: null, colors: null, indices: new Uint16Array([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5]) }];
}
const pointsOf = (eaves: Float32Array): Point[] => Array.from({ length: eaves.length / 3 }, (_, i) => [...eaves.subarray(i * 3, i * 3 + 3)] as unknown as Point);

describe('eaves', () => {
  test('are the low edges of a gable, not its sloping ones', () => {
    const places = pointsOf(findEaves(gable()));
    expect(places.length).toBeGreaterThan(150);
    for (const [, y, z] of places) {
      expect(Math.abs(Math.abs(z) - 2)).toBeLessThan(0.17);
      expect(y).toBeLessThan(3.17);
    }
    expect(new Set(places.map(([, , z]) => Math.sign(z))).size).toBe(2);
  });

  test('are none near the ground, and none beside a warm chimney', () => {
    expect(findEaves(gable(-2.5))).toHaveLength(0);
    const places = pointsOf(findEaves(gable(), [[0, 2, 4]]));
    expect(places.length).toBeGreaterThan(100);
    expect(places.every(([x, , z]) => Math.hypot(x, z - 2) >= 0.9)).toBe(true);
  });

  test.each(['house-cottage', 'frostgard-inn-tavern', 'lumeshire-house-double'])('%s has them, and tells where its smoke comes out', (id) => {
    for (const mesh of [generateHouse(createHouseRecipe(id)), generateHouse(createHouseRecipe(id), { level: 'middle' }), generateHouse(createHouseRecipe(id), { interior: true })]) {
      expect(mesh.eaves.length).toBeGreaterThan(300);
      expect(mesh.chimneys.length).toBeGreaterThan(0);
      for (const mouth of mesh.chimneys) expect(Math.abs(topAt(mesh, mouth) - mouth[1])).toBeLessThan(0.4);
    }
    expect(generateHouse(createHouseRecipe(id), { level: 'far' }).eaves).toHaveLength(0);
  }, 60_000);
});

/** The highest thing round a place. */
function topAt({ parts }: HouseMesh, [x, , z]: Point): number {
  let top = 0;
  for (const { positions: p } of parts) {
    for (let i = 0; i < p.length; i += 3) if (Math.hypot((p[i] as number) - x, (p[i + 2] as number) - z) < 0.5) top = Math.max(top, p[i + 1] as number);
  }
  return top;
}

test('icicles hang down from the eaves, the same for the same seed', () => {
  const eaves = findEaves(gable());
  const weather = createHouseWeather();
  const ice = createIcicles({ level: 'near', eaves }, 7, weather)!;
  const geometry = ice.geometry.getAttribute('position').array;
  expect(geometry).toEqual(createIcicles({ level: 'near', eaves }, 7, weather)!.geometry.getAttribute('position').array);
  expect(geometry).not.toEqual(createIcicles({ level: 'near', eaves }, 8, weather)!.geometry.getAttribute('position').array);
  ice.geometry.computeBoundingBox();
  const { min, max } = ice.geometry.boundingBox!;
  expect(max.y).toBeLessThan(3.17);
  expect(min.y).toBeGreaterThan(3 - 1.1);
  expect(createIcicles({ level: 'middle', eaves }, 7, weather)!.geometry.index!.count).toBeLessThan(ice.geometry.index!.count);
  expect(createIcicles({ level: 'far', eaves }, 7, weather)).toBeNull();
});
