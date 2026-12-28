import { shapeRandom } from './ShapeMesh.js';

/** Square metres of a roof for each sheet of tin that mends it. */
const EACH = 3.2, WAVES = 7;
const RUST = [[2.3, 1.05, 0.62], [1.7, 0.95, 0.7], [1.5, 1.45, 1.4], [1.1, 1.25, 1.5]];

/** Sheets of ribbed tin nailed over the holes of a roof, none of them straight. */
export function buildShapeRoofPatches(plan, mesh, recipe, surface, hidden) {
  const p = plan.primitive;
  if (p.roof.patches !== 'tin' || p.roof.family === 'flat') return;
  const length = plan.curve.length, middle = surface.point(0, 0), eave = surface.point(0, 1);
  const run = Math.hypot(...eave.map((v, k) => v - middle[k])) || 1;
  const count = Math.min(14, Math.max(2, Math.round((p.footprint.width * p.footprint.depth) / EACH)));
  for (let i = 0; i < count; i += 1) {
    const random = (what) => shapeRandom(recipe.seed, p.id, `tin-${what}`, i);
    // One after another round the roof, so that they do not all lie on one slope.
    const u = ((i + random('along') * 0.8) / count) * length, wide = 0.75 + random('wide') * 0.6, tall = (0.8 + random('tall') * 0.6) / run;
    const top = 0.3 + random('up') * Math.max(0, 0.64 - tall), skew = (random('skew') - 0.5) * 0.3, tint = RUST[Math.floor(random('rust') * RUST.length)];
    const [a, b] = [surface.point(u - 0.3, 0.8), surface.point(u + 0.3, 0.8)], stretch = Math.max(0.5, Math.hypot(...a.map((v, k) => v - b[k])) / 0.6);
    // Which way round the outline goes tells which side of a sheet is the upper one.
    const at = (s, t, over) => surface.point(((u + ((s - 0.5) * wide) / stretch + (skew * t) / stretch) % length + length) % length, Math.min(0.99, top + tall * t), 0.085 + over);
    const cells = [];
    for (let k = 0; k < WAVES * 2; k += 1) {
      const rib = (n) => (n % 2) * 0.028, [s0, s1] = [k / (WAVES * 2), (k + 1) / (WAVES * 2)];
      cells.push([[at(s0, 0, rib(k)), at(s1, 0, rib(k + 1)), at(s1, 1, rib(k + 1)), at(s0, 1, rib(k))], 0.82 + (k % 2) * 0.2 + shapeRandom(recipe.seed, p.id, 'tin-rib', `${i}:${k}`) * 0.2]);
    }
    const points = cells.flatMap(([corners]) => corners), spread = Math.max(...[0, 1, 2].map((k) => Math.max(...points.map((v) => v[k])) - Math.min(...points.map((v) => v[k]))));
    // One that would be folded over a ridge or a corner stays on the ground.
    if (spread > 2.1 || hidden(points)) continue;
    for (const [[p0, p1, p2, p3], shade] of cells) {
      const up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
      const corners = up > 0 ? [p0, p1, p2, p3] : [p3, p2, p1, p0], color = tint.map((v) => v * shade);
      mesh.quad(...corners, color);
      const foot = [p3, p2].map((v) => [v[0], v[1] - 0.05, v[2]]);
      mesh.quad(...(up > 0 ? [p3, p2, foot[1], foot[0]] : [p2, p3, foot[0], foot[1]]), color.map((v) => v * 0.45));
    }
  }
}
