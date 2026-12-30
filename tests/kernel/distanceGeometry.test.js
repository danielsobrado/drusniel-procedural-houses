import { expect, test } from 'vitest';
import { Matrix4, Vector3 } from 'three/webgpu';
import { openingStations } from '../../src/kernel/workshop/shapes/ShapeOpenings.js';
import { roofRelief } from '../../src/kernel/workshop/village/RoofRelief.js';

test('each coarse reveal and pane shares both spring points and the crown', () => {
  for (const profile of ['square', 'arched', 'pointed']) {
    const opening = { profile, width: 1.2 };
    const stations = openingStations(opening, 1, 24);
    expect(stations).toEqual(openingStations(opening, 1, 8));
    expect(stations[0]).toBe(0);
    expect(stations.at(-1)).toBe(opening.width);
    expect(stations[stations.length >> 1]).toBe(0.6);
    expect(stations.length).toBeLessThan(25);
    expect(stations.every((x, i) => !i || x > stations[i - 1])).toBe(true);
    expect(openingStations(opening, 2, 24)).toHaveLength(25);
  }
});

test('continuous lips face out on either roof winding', () => {
  for (const sign of [1, -1]) {
    const face = { span: () => 4, point: (s, r) => [sign * s * 4, 0, r * 2] };
    const mesh = roofRelief([face], 2, (f, s, r) => ({
      position: new Vector3(...f.point(s, r)), normal: new Vector3(0, 1, 0), basis: new Matrix4()
    }));
    const { normal, position } = mesh.attributes;
    expect(position.array.every(Number.isFinite)).toBe(true);
    for (let i = 0; i < position.count; i += 3) {
      if ([i, i + 1, i + 2].every(j => position.getY(j) > 0)) expect(normal.getY(i)).toBeGreaterThan(0);
    }
    mesh.dispose();
  }
});
