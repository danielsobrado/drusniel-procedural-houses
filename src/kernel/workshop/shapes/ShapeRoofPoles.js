import { placeShapePoint } from './ShapePaths.js';
import { shapeRandom } from './ShapeMesh.js';

/** How far down a slope the poles lie: 0 is the ridge, 1 the eaves. */
const ROWS = Object.freeze([0.24, 0.56, 0.86]);
const SIDES = 6;
const STEP = 0.8;

/** Peeled poles laid along both slopes of a gable, to hold the boards down in the wind. */
export function buildShapeRoofPoles(plan, mesh, recipe, surface, hidden) {
  const p = plan.primitive, { roof } = p;
  if (roof.poles !== 'laid' || roof.family !== 'gable') return;
  const deep = roof.axis === 'depth', reach = (size) => (size * p.taper) / 2 + p.thickness / 2 + roof.overhang;
  const [half, slope] = deep ? [reach(p.footprint.depth), reach(p.footprint.width)] : [reach(p.footprint.width), reach(p.footprint.depth)];
  for (const side of [-1, 1]) {
    for (const [row, down] of ROWS.entries()) {
      const random = (what) => shapeRandom(recipe.seed, p.id, `roof-pole-${what}`, `${side}:${row}`);
      const thick = 0.05 + random('thick') * 0.025, value = 0.72 + random('tone') * 0.2, tint = [value, value, value];
      // No two are cut alike, and none lies quite level.
      const from = -half + random('from') * 0.3, to = half - random('to') * 0.3, tilt = (random('tilt') - 0.5) * 0.22;
      const count = Math.max(2, Math.ceil((to - from) / STEP));
      const rings = Array.from({ length: count + 1 }, (_, i) => {
        const along = from + ((to - from) * i) / count, across = side * (slope * down + tilt * (i / count - 0.5));
        const [x, z] = placeShapePoint(p, deep ? [across, along] : [along, across]);
        const up = surface.normalAt(x, z), middle = [x, surface.heightAt(x, z), z].map((v, k) => v + up[k] * (thick + 0.03));
        return { middle, up, along };
      });
      const run = rings.at(-1).middle.map((v, k) => v - rings[0].middle[k]), length = Math.hypot(...run) || 1;
      const ahead = run.map((v) => v / length);
      const at = ({ middle, up }, turn) => {
        const out = [ahead[1] * up[2] - ahead[2] * up[1], ahead[2] * up[0] - ahead[0] * up[2], ahead[0] * up[1] - ahead[1] * up[0]];
        const angle = (turn * Math.PI * 2) / SIDES, c = Math.cos(angle) * thick, s = Math.sin(angle) * thick;
        return middle.map((v, k) => v + out[k] * c + up[k] * s);
      };
      for (let i = 0; i < count; i += 1) {
        if (hidden([rings[i].middle, rings[i + 1].middle])) continue;
        for (let turn = 0; turn < SIDES; turn += 1) {
          const uv = (t, ring) => [(t * thick * Math.PI * 2) / SIDES, ring.along];
          mesh.quad(at(rings[i], turn), at(rings[i + 1], turn), at(rings[i + 1], turn + 1), at(rings[i], turn + 1), tint,
            [uv(turn, rings[i]), uv(turn, rings[i + 1]), uv(turn + 1, rings[i + 1]), uv(turn + 1, rings[i])]);
        }
      }
      for (const [ring, sign] of [[rings[0], -1], [rings.at(-1), 1]]) {
        for (let turn = 0; turn < SIDES; turn += 1) {
          const edge = [at(ring, turn), at(ring, turn + 1)];
          mesh.triangle(ring.middle, ...(sign < 0 ? edge : edge.reverse()), tint);
        }
      }
    }
  }
}
