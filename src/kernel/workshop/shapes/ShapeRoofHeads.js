import { shapeRandom } from './ShapeMesh.js';

/** A beast's head and neck, seen from the side: metres along the board and across it, from where two boards cross. */
const BEAST = Object.freeze([
  [0, -0.1], [0.42, -0.1], [0.62, -0.05], [0.8, 0.07], [0.98, 0.05], [1.1, 0.1], [1.0, 0.17], [1.12, 0.22], [0.92, 0.3], [0.74, 0.29], [0.66, 0.4], [0.6, 0.24], [0.42, 0.12], [0, 0.1],
]);
const THICK = 0.075;

/** The boards of a gable run on past the ridge, cross there and end in carved heads. */
export function buildShapeRoofHeads(plan, mesh, recipe, surface, hidden) {
  const p = plan.primitive;
  if (p.roof.heads !== 'crossed' || p.roof.family !== 'gable') return;
  for (const [end, line] of surface.vergeLines().entries()) {
    const middle = line.length >> 1, top = line[middle];
    const size = Math.min(1, Math.max(0.55, p.footprint.width / 9));
    for (const side of [-1, 1]) {
      // The board climbs from one eave: its direction near the ridge goes on past it.
      const below = line[middle - side * Math.min(3, middle)];
      const run = [0, 1, 2].map((k) => top[k] - below[k]), length = Math.hypot(...run) || 1;
      const along = run.map((v) => v / length), flat = Math.hypot(along[0], along[2]) || 1;
      const up = [(-along[0] / flat) * along[1], flat, (-along[2] / flat) * along[1]];
      const out = [along[2] / flat, 0, -along[0] / flat], first = side * THICK * 0.55;
      const place = ([x, y], depth) => top.map((v, k) => v + along[k] * x * size + up[k] * y * size + out[k] * depth);
      const front = BEAST.map((point) => place(point, first + THICK / 2)), back = BEAST.map((point) => place(point, first - THICK / 2));
      if (hidden([front[5]])) continue;
      const value = 0.86 + shapeRandom(recipe.seed, p.id, 'roof-head', `${end}:${side}`) * 0.14, tint = [value, value * 0.97, value * 0.93];
      const uv = ([x, y]) => [y * size, x * size], heart = [0.55, 0.1];
      for (let i = 0; i < BEAST.length; i++) {
        const j = (i + 1) % BEAST.length;
        faced(mesh, [place(heart, first + THICK / 2), front[i], front[j]], out, tint, [heart, BEAST[i], BEAST[j]].map(uv));
        faced(mesh, [place(heart, first - THICK / 2), back[i], back[j]], out.map((v) => -v), tint, [heart, BEAST[i], BEAST[j]].map(uv));
        mesh.quad(front[i], back[i], back[j], front[j], tint.map((v) => v * 0.8));
      }
    }
  }
}

function faced(mesh, points, out, tint, uvs) {
  const [a, b, c] = points, u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]);
  const facing = (u[1] * v[2] - u[2] * v[1]) * out[0] + (u[2] * v[0] - u[0] * v[2]) * out[1] + (u[0] * v[1] - u[1] * v[0]) * out[2];
  if (facing > 0) mesh.triangle(a, b, c, tint, uvs);
  else mesh.triangle(a, c, b, tint, [uvs[0], uvs[2], uvs[1]]);
}
