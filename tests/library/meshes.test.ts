import { describe, expect, test } from 'vitest';
import { createHouseRecipe } from '../../src/library/presets';
import { generateHouse, houseTransferables } from '../../src/library/index';

describe('meshes', () => {
  test('are the same on every run', () => {
    const recipe = createHouseRecipe('house-smithy', { seed: 4 });
    const [a, b] = [generateHouse(recipe), generateHouse(recipe)];
    expect(a.parts.map(({ positions }) => positions)).toEqual(b.parts.map(({ positions }) => positions));
    expect(a.parts.map(({ occlusion }) => occlusion)).toEqual(b.parts.map(({ occlusion }) => occlusion));
  });

  test.each(['house-cottage', 'house-townhouse', 'tower', 'gatehouse', 'manor', 'prop-well', 'prop-barrels', 'timber-cottage'])('%s is sound and gets lighter with distance', (id) => {
    const recipe = createHouseRecipe(id, { ivy: false });
    const [near, middle, far] = (['near', 'middle', 'far'] as const).map((level) => generateHouse(recipe, { level }));
    for (const mesh of [near, middle, far]) {
      for (const part of mesh!.parts) {
        const vertices = part.positions.length / 3;
        expect(part.positions.every(Number.isFinite)).toBe(true);
        expect(part.normals.length).toBe(vertices * 3);
        expect(part.occlusion.length).toBe(vertices);
        expect(part.indices.every((index) => index < vertices)).toBe(true);
      }
    }
    expect(middle!.stats.triangles).toBeLessThanOrEqual(near!.stats.triangles);
    expect(far!.stats.triangles).toBeLessThanOrEqual(middle!.stats.triangles);
    // The outline stays: at most 5 % of the size, or 12 cm, on either side.
    for (const k of [0, 2] as const) {
      const size = middle!.bounds.max[k] - middle!.bounds.min[k];
      expect(far!.bounds.max[k]).toBeGreaterThanOrEqual(middle!.bounds.max[k] - Math.max(0.12, size * 0.05) - 1e-6);
    }
    const welded = near!.stats.vertices / (near!.stats.triangles * 3);
    expect(welded).toBeLessThan(0.95);
  });

  test('keep their components apart in the same place', () => {
    const recipe = createHouseRecipe('house-cottage');
    const apart = generateHouse(recipe, { components: true });
    const merged = generateHouse(recipe);
    expect(apart.parts.length).toBeGreaterThan(merged.parts.length);
    expect(apart.stats.triangles).toBe(merged.stats.triangles);
    expect(apart.bounds).toEqual(merged.bounds);
    expect(apart.parts.every(({ component, region }) => component !== null && region !== null)).toBe(true);
  });

  test('hand over every buffer once', () => {
    const mesh = generateHouse(createHouseRecipe('prop-well'));
    const buffers = houseTransferables([mesh, mesh]);
    expect(new Set(buffers).size).toBe(buffers.length);
    expect(buffers.length).toBeGreaterThan(mesh.parts.length * 3);
  });
});
