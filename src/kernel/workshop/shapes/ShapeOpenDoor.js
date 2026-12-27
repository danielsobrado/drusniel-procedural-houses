import { shapeRandom } from './ShapeMesh.js';
import { shapeOpeningTop } from './ShapeOpenings.js';
import { noteOpening } from '../OpenHouseMode.js';

const LEAF_THICKNESS = 0.05;
/** Straight cuts that make the arched head of one plank. */
const HEAD_CUTS = 3;
/** Short of a right angle, as a heavy door comes to rest. */
const SWING = 1.42;

/** Notes a hole for rooms and light: its foot in the middle of the wall, and which way is out. */
export function noteShapeOpening(plan, surface, opening) {
  if (opening.role === 'slit') return;
  const at = opening.at * surface.length, { thickness } = plan.primitive;
  const centre = surface.point(at, opening.bottom, 0), out = surface.point(at, opening.bottom, thickness / 2);
  const length = Math.hypot(out[0] - centre[0], out[2] - centre[2]) || 1;
  noteOpening({
    kind: opening.role, centre, normal: [(out[0] - centre[0]) / length, (out[2] - centre[2]) / length],
    width: opening.width, height: Math.min(opening.height, surface.ceiling(at) - opening.bottom), depth: thickness,
  });
}

/** Planks of one leaf turned in on its hinge. `side` is the jamb it hangs on: -1 or 1 along the wall. */
function leaf(plan, mesh, recipe, surface, opening, side, width) {
  const middle = opening.at * surface.length, hinge = middle + side * (opening.width / 2 - 0.02);
  const { thickness } = plan.primitive;
  const foot = surface.point(hinge, opening.bottom, -thickness / 2 + 0.03);
  const next = surface.point(hinge - side * 0.05, opening.bottom, -thickness / 2 + 0.03);
  const inner = surface.point(hinge, opening.bottom, -thickness / 2 - 0.02);
  const unit = (p) => {
    const d = [p[0] - foot[0], p[2] - foot[2]], length = Math.hypot(...d) || 1;
    return [d[0] / length, d[1] / length];
  };
  const along = unit(next), into = unit(inner);
  const run = [along[0] * Math.cos(SWING) + into[0] * Math.sin(SWING), along[1] * Math.cos(SWING) + into[1] * Math.sin(SWING)];
  const across = [-run[1] * LEAF_THICKNESS / 2, run[0] * LEAF_THICKNESS / 2];
  const planks = Math.max(3, Math.round(width / 0.2));
  const cap = surface.ceiling(middle);
  for (let i = 0; i < planks; i++) {
    const a = (width * i) / planks + 0.004, b = (width * (i + 1)) / planks - 0.004;
    const y0 = foot[1] + 0.03;
    // Cut to the arch it closes: every plank follows the curve, and none ends square.
    const cuts = opening.profile === 'square' ? 1 : HEAD_CUTS;
    const head = Array.from({ length: cuts + 1 }, (_, k) => {
      const d = a + ((b - a) * k) / cuts;
      return [d, Math.max(y0 + 0.2, foot[1] - opening.bottom + Math.min(cap, shapeOpeningTop(opening, opening.width / 2 - d)) - 0.04)];
    });
    const tone = 0.7 + shapeRandom(recipe.seed, plan.id, 'open-door', `${opening.id}:${side}:${i}`) * 0.22;
    const corner = (d, s, y) => [foot[0] + run[0] * d + across[0] * s, y, foot[2] + run[1] * d + across[1] * s];
    const color = [tone, tone, tone];
    for (let k = 0; k < cuts; k++) {
      const [[d0, y1], [d1, y2]] = [head[k], head[k + 1]];
      mesh.quad(corner(d0, -1, y0), corner(d0, -1, y1), corner(d1, -1, y2), corner(d1, -1, y0), color);
      mesh.quad(corner(d1, 1, y0), corner(d1, 1, y2), corner(d0, 1, y1), corner(d0, 1, y0), color);
      mesh.quad(corner(d0, 1, y1), corner(d1, 1, y2), corner(d1, -1, y2), corner(d0, -1, y1), color);
    }
    const [first, last] = [head[0][1], head[cuts][1]];
    mesh.quad(corner(b, -1, y0), corner(b, -1, last), corner(b, 1, last), corner(b, 1, y0), color);
    mesh.quad(corner(a, 1, y0), corner(a, 1, first), corner(a, -1, first), corner(a, -1, y0), color);
    mesh.quad(corner(a, -1, y0), corner(b, -1, y0), corner(b, 1, y0), corner(a, 1, y0), color);
  }
}

/** A door that somebody left open: one leaf, or two where the way is wide. */
export function buildShapeOpenDoor(plan, meshes, recipe, surface, opening) {
  if (opening.width > 1.7) for (const side of [-1, 1]) leaf(plan, meshes.inserts, recipe, surface, opening, side, opening.width / 2 - 0.03);
  else leaf(plan, meshes.inserts, recipe, surface, opening, -1, opening.width - 0.05);
}
