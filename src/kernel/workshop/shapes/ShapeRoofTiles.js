import { repairField } from '../../craft/RoofCharacter.js';
import { detailedEnvelope, runoff } from '../../craft/Weathering.js';
import { shapeRandom } from './ShapeMesh.js';
import { planShapeRoofTiles } from './ShapeRoofLayout.js';
import { shapeBoardTone } from './ShapeBoarding.js';
import { addShapeTurfGrowth, shapeTurfTone } from './ShapeRoofTurf.js';
import { irregularityAmount } from '../ProceduralWorkshopIrregularity.js';

/**
 * Chamfered, overlapping tiles have real shaded edges, without separate scene objects. Like
 * hand-laid tiles they are never quite in line: each course's lower edge wavers, every tile sits
 * at its own lift and twist, and with age a few slip down the slope, go missing (the deck shows),
 * or darken with moss and soot. All of it is keyed per tile, so edits elsewhere never reshuffle it.
 */
export function buildShapeRoofTiles(plan, mesh, surface, recipe, hidden) {
  const boards = plan.primitive.roof.cover === 'boards', turf = plan.primitive.roof.cover === 'turf';
  const p = plan.primitive, amount = irregularityAmount(recipe, 'shingle'), age = p.age ?? 0.22;
  // How deep one sees each lie over the next.
  const repair = repairField(recipe, p.id, turf ? 0 : age);
  const edge = turf ? 0.07 : 0.024;
  for (const tile of planShapeRoofTiles(plan, surface, recipe.seed, amount)) {
      const { key, u0: left, u1: right, t0: top } = tile;
      const random = (lane) => shapeRandom(recipe.seed, p.id, `tile-${lane}`, key);
      const fresh = repair((left + right) / 2, tile.row);
      if (!fresh && tile.row > 0 && random('missing') < age * 0.02 * (0.5 + amount)) continue;
      const slipped = !fresh && random('slip') < age * 0.05 * (0.5 + amount);
      // Metres the lower edge moves down-slope: a slow wave along the course, per-tile scatter, slips.
      const drop = Math.sin(left * 1.7 + tile.row * 2.1) * 0.012 * amount + (random('drop') - 0.35) * (boards ? 0.2 : 0.03) * amount
        + (slipped ? 0.05 + random('slip-depth') * 0.05 : 0);
      const bottom = Math.min(1, Math.max(top + (tile.t1 - top) * 0.6, tile.t1 + drop * (tile.t1 - top) / (tile.exposed + 0.055)));
      const cut = (0.045 + shapeRandom(recipe.seed, p.id, 'tile-corner', key) * 0.025) * (boards ? 0.4 : 1);
      const du = (right - left) * cut, dt = (bottom - top) * cut;
      const coordinates = [
        [left, top + dt], [left + du, top], [right - du, top], [right, top + dt],
        [right, bottom - dt], [right - du, bottom], [left + du, bottom], [left, bottom - dt],
      ];
      const lift = (turf ? 0.05 : 0.016) + shapeRandom(recipe.seed, p.id, 'tile-relief', key) * (turf ? 0.045 : 0.02) * (0.5 + amount);
      const twist = (random('twist') - 0.5) * 0.022 * (0.3 + amount) + (slipped ? 0.012 : 0);
      const liftAt = (u, t) => lift + (t - top) / (bottom - top) * 0.025 + twist * ((u - left) / (right - left) - 0.5);
      const points = coordinates.map(([u, t]) => surface.point(u, t, liftAt(u, t)));
      const area = points.reduce((sum, a, i) => {
        const b = points[(i + 1) % points.length];
        return sum + a[0] * b[2] - b[0] * a[2];
      }, 0);
      if (Math.abs(area) < 1e-8 || hidden(points)) continue;
      const value = 0.82 + shapeRandom(recipe.seed, p.id, 'roof-tiles', key) * 0.15;
      const base = boards ? shapeBoardTone(recipe, plan, `roof:${key}`) : turf ? shapeTurfTone(recipe, plan, key) : recipe.topStyle === 'terracotta' ? [value * 1.04, value, value * 0.94]
        : [value * 0.93, value, value * 1.05];
      // Old roofs gather moss on some tiles and soot on others; a fresh roof stays clean.
      const weathered = fresh ? [1 + fresh, 1 + fresh * 0.72, 1 + fresh * 0.38] : random('moss') < age * 0.28 ? [0.8, 0.9, 0.72] : random('soot') < age * 0.12 ? [0.78, 0.77, 0.76]
        // Here and there one was replaced, and has not weathered yet.
        : random('replaced') < age * 0.03 ? [1.26, 1.18, 1.12] : [1, 1, 1];
      const wet = !fresh && detailedEnvelope(recipe) ? runoff(recipe.seed,left,bottom,age) : 0;
      const tint = base.map((v,i) => v*weathered[i]*(1-wet*(i === 1 ? 0.72 : 1)));
      // The host can fold a tile around a rounded gable end; each triangle retains upward winding.
      const face = area > 0 ? points.toReversed() : points;
      const uvs = boards ? boardUvs(face, tile, surface, value) : face.map(([x, , z]) => surface.uvAt(x, z));
      const normals = face.map(([x, , z]) => surface.normalAt(x, z));
      for (let i = 1; i < face.length - 1; i++) {
        const a = face[0], b = face[i], c = face[i + 1];
        const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
        if (Math.abs(up) < 1e-8) continue;
        const j = up > 0 ? i : i + 1, k = up > 0 ? i + 1 : i;
        mesh.triangle(a, face[j], face[k], tint, [uvs[0], uvs[j], uvs[k]], [normals[0], normals[j], normals[k]]);
      }
      const shadow = tint.map((v) => v * 0.64);
      for (let i = 3; i < 7; i++) {
        const a = points[i], b = points[i + 1];
        const lip = [a, [a[0], a[1] - edge, a[2]], [b[0], b[1] - edge, b[2]], b];
        mesh.quad(...(area > 0 ? lip.toReversed() : lip), shadow);
      }
      if (turf) addShapeTurfGrowth(mesh, surface, recipe, plan, tile);
  }
}

/** Metres across and along a board, from its upper end. */
function boardUvs(points, { u0, u1, t0, t1 }, surface, shift) {
  const top = surface.point((u0 + u1) / 2, t0), foot = surface.point((u0 + u1) / 2, t1);
  const run = foot.map((v, k) => v - top[k]), length = Math.hypot(...run) || 1, flat = Math.hypot(run[0], run[2]) || 1;
  return points.map((point) => {
    const from = point.map((v, k) => v - top[k]);
    return [(from[2] * run[0] - from[0] * run[2]) / flat + shift * 9, from.reduce((sum, v, k) => sum + v * run[k], 0) / length + shift * 5];
  });
}
