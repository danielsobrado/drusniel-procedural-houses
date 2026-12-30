import { distanceBake } from '../WorkshopGeometryMode.js';
import { craft } from '../../craft/settings.generated.js';
import { shapeChoice } from './ShapeValidation.js';
import { shapeRandom } from './ShapeMesh.js';

/** How a wall of planks is laid: boards on end, boards lying one over the other, round logs, or a fence of stakes. */
export const SHAPE_BOARDINGS = Object.freeze(['upright', 'lying', 'logs', 'stakes']);
/** Metres from one board or log to the next above it, and how long one piece is. */
export const BOARD_COURSE = Object.freeze({ lying: 0.21, logs: 0.29 });
export const BOARD_LENGTH = Object.freeze({ lying: 2.6, logs: 4.2 });
/** How far a log stands before the wall, and how far it runs on past a corner. */
const LOG_BELLY = 0.13, LOG_TAIL = 0.34;
const ROUND = 7;

/** Metres a stake is wide, and how far the tallest stands over its fence. */
export const STAKE = Object.freeze({ width: 0.15, over: 0.34 });

/** Where one stake ends: each is cut at its own height, and aslant with one blow. */
export function shapeStakeTop(recipe, plan, key) {
  const random = (lane) => shapeRandom(recipe.seed, plan.id, `stake-${lane}`, key);
  const top = plan.primitive.height + 0.08 + random('height') * (STAKE.over - 0.12), slant = (random('slant') - 0.5) * 0.14;
  return [top + slant, top - slant];
}

/** Only what departs from boards on end is written, so older designs stay as they are. */
export function normalizeShapeBoarding(source) {
  const boarding = shapeChoice(source.boarding, 'boarding', 'upright', SHAPE_BOARDINGS);
  return source.surface === 'planks' && boarding !== 'upright' ? { boarding } : {};
}

/** Old wood: every piece has weathered its own way, some silver, some still brown. */
export function shapeBoardTone(recipe, plan, key) {
  const random = (lane) => shapeRandom(recipe.seed, plan.id, `board-${lane}`, key);
  const value = 0.74 + random('value') * 0.26 - (random('dark') < 0.12 ? 0.14 : 0);
  const warm = (random('warm') - 0.5) * 0.12;
  return [value * (1 + warm), value, value * (1 - warm)];
}

/** One log between two places on a wall: a rounded front that keeps to the wall's curve. */
export function addShapeLog(mesh, surface, { u0, u1, low, high, offset, color, thick = 1, ends = [false, false], shift = 0, detail = 2 }) {
  if (distanceBake()) {
    const depth = offset + craft.bake.logDepth * thick * 0.64;
    const corners = [[u0, low[0], 0], [u1, low[1], 0], [u1, high[1], 1], [u0, high[0], 1]];
    if (!surface.clockwise) corners.reverse();
    mesh.quad(...corners.map(([u,y]) => surface.point(u,y,depth)), color,
      corners.map(([u,,t]) => [u / craft.bake.logLength + shift, t]));
    return;
  }
  const sides = detail >= 2 ? ROUND : craft.distance.logSides;
  const ring = (u, side) => {
    const middle = (low[side] + high[side]) / 2, half = (high[side] - low[side]) / 2;
    const foot = surface.point(u, middle, offset), out = surface.point(u, middle, offset + 1);
    const flat = Math.hypot(out[0] - foot[0], out[2] - foot[2]) || 1;
    const nx = (out[0] - foot[0]) / flat, nz = (out[2] - foot[2]) / flat;
    return Array.from({ length: sides + 1 }, (_, step) => {
      const angle = Math.PI * step / sides;
      const sine = Math.sin(angle), cosine = -Math.cos(angle);
      return {
        place: surface.point(u, middle + half * cosine, offset + LOG_BELLY * thick * sine),
        normal: [nx * sine, cosine, nz * sine],
        uv: [((angle * half) / Math.PI) * 3 + shift, u + shift * 7],
      };
    });
  };
  const rings = [ring(u0, 0), ring(u1, 1)];
  const wind = (points) => (surface.clockwise ? points : points.toReversed());
  const quad = (points, tone, smooth = true) => {
    const turned = wind(points);
    mesh.quad(...turned.map((v) => v.place), tone, turned.map((v) => v.uv), smooth ? turned.map((v) => v.normal) : undefined);
  };
  for (let step = 0; step < sides; step++) {
    // Rain and light reach the belly of a log; the seam between two stays dark.
    const shade = 0.62 + 0.38 * Math.sin((Math.PI * (step + 0.5)) / sides);
    quad([rings[0][step], rings[1][step], rings[1][step + 1], rings[0][step + 1]], color.map((v) => v * shade));
  }
  for (const side of [0, 1]) {
    if (!ends[side]) continue;
    const rim = rings[side].map(v => v.place);
    for (let step = 1; step < sides; step++) {
      const points = side ? [rim[0], rim[step], rim[step + 1]] : [rim[0], rim[step + 1], rim[step]];
      mesh.triangle(...wind(points), color.map((v) => v * 0.9));
    }
  }
}

/** Logs cross at the corners of a house and run on past each other, in turns from one course to the next. */
export function addShapeLogTails(mesh, surface, { row, y0, y1, thickness, tone }) {
  const middle = (y0 + y1) / 2, radius = (y1 - y0) / 2, near = 0.02;
  for (const [index, corner] of (surface.corners ?? []).entries()) {
    // The side that ends here, or the one that begins here.
    const way = (row + index) % 2 ? 1 : -1;
    const at = surface.point(corner - way * near, middle, thickness / 2), before = surface.point(corner - way * 0.4, middle, thickness / 2);
    const run = Math.hypot(at[0] - before[0], at[2] - before[2]) || 1, along = [(at[0] - before[0]) / run, (at[2] - before[2]) / run];
    if (surface.excluded(corner - way * 0.1, middle)) continue;
    const side = [-along[1], along[0]], color = tone(`${row}:${index}`);
    const ring = (distance) => Array.from({ length: 10 }, (_, step) => {
      const angle = (step * Math.PI) / 5, out = Math.cos(angle) * radius * 0.94;
      return [at[0] + along[0] * distance + side[0] * out, middle + Math.sin(angle) * radius * 0.94 + (at[1] - middle), at[2] + along[1] * distance + side[1] * out];
    });
    const root = ring(-0.12), tip = ring(LOG_TAIL * (0.8 + shapeRandom(row + 1, String(index), 'log-tail', row) * 0.4));
    const heart = [0, 1, 2].map((k) => tip.reduce((sum, v) => sum + v[k], 0) / tip.length);
    for (let step = 0; step < root.length; step++) {
      const next = (step + 1) % root.length;
      mesh.quad(root[step], root[next], tip[next], tip[step], color,
        [[step * 0.09, 0], [step * 0.09 + 0.09, 0], [step * 0.09 + 0.09, 0.45], [step * 0.09, 0.45]]);
      // The cut end is paler than the weathered bark side.
      mesh.triangle(tip[step], tip[next], heart, color.map((v) => v * 1.12));
    }
  }
}
