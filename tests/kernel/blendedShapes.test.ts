import { describe, expect, it } from 'vitest';
import { carve, merge, skin } from '../../src/kernel/workshop/shapes/fittings/blended.js';
import { createHouseWalkMap } from '../../src/library/collision';
import { generateHouse } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

type P = [number, number, number];
const ball = (x: number, r: number) => (p: P) => Math.hypot(p[0] - x, p[1], p[2]) - r;

function triangles(field: (p: P) => number): { points: P[]; normals: P[] }[] {
  const found: { points: P[]; normals: P[] }[] = [];
  skin(field, [-3, -2, -2], [3, 2, 2], 0.2, (points: P[], normals: P[]) => found.push({ points, normals }));
  return found;
}

describe('blended shapes', () => {
  it('closes a skin that lies on the solid and looks outward', () => {
    const field = (p: P) => carve(merge(ball(-0.7, 1)(p), ball(0.7, 1)(p), 0.5), ball(0, 0.5)([p[0], p[1] - 1, p[2]]), 0.1);
    const edges = new Map<string, number>();
    for (const { points, normals } of triangles(field)) {
      const [a, b, c] = points as [P, P, P];
      const [u, v] = [b.map((n, k) => n - a[k]!), c.map((n, k) => n - a[k]!)] as [P, P];
      const flat = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(flat.reduce((sum, n, k) => sum + n * (normals[0]![k]! + normals[1]![k]! + normals[2]![k]!), 0)).toBeGreaterThan(0);
      points.forEach((p, i) => {
        expect(Math.abs(field(p))).toBeLessThan(0.03);
        const [from, to] = [p.join(), points[(i + 1) % 3]!.join()];
        edges.set(`${from}|${to}`, (edges.get(`${from}|${to}`) ?? 0) + 1);
      });
    }
    for (const [edge, count] of edges) expect(edges.get(edge.split('|').reverse().join('|'))).toBe(count);
  });

  it('fills the seam between two solids', () => {
    expect(merge(0.1, 0.1, 0.5)).toBeLessThan(0);
    expect(merge(0.1, 2, 0.5)).toBe(0.1);
  });

  it('lets one walk into the den, round the hoard and to the gallery', () => {
    const walk = createHouseWalkMap(generateHouse(createHouseRecipe('wyrmreach-lair-dragon')));
    for (const [x, z] of [[0, 2], [-3.6, -3.4], [3.9, -5.4], [4.6, -7.9]] as const) expect(walk.floorUnder(x, z, 0.5) ?? 0, `${x}, ${z}`).toBeLessThan(0.4);
  });
});
