import { createShapeRoofSurface } from './ShapeRoofSurface.js';
import { createShapeRoofHeightField } from './ShapeRoofHeight.js';
import { shapeBaseTop } from './ShapeProfile.js';
import { clipShapePolygon, convexShapePlanes, convexShapeWallPlanes, interpolateShapeVertex, planeSide, splitShapeFootprint } from './ShapePolygonClip.js';

const triangles = (polygon) => Array.from({ length: Math.max(0, polygon.length - 2) }, (_, i) => [polygon[0], polygon[i + 1], polygon[i + 2]]);
// Two shells own the same space only when their whole envelope matches, vertical profile and crown included.
const positionKey = (p, roofs) => JSON.stringify([p.position, p.rotation, p.elevation, p.height, p.footprint, p.taper, p.thickness,
  p.base, p.stages, p.crown, roofs ? p.roof : null]);

const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const apartFrom = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const ROOT_STEPS = 10;
const ROOT_CLOSE = 1e-7;

/**
 * Where a surface crosses an edge no longer than some 12 cm. A chord finds it in two or three tries, as the surface is
 * almost straight there; halving takes over an end that would otherwise stay put.
 */
function surfaceRoot(signed) {
  return (a, b, sa) => {
    let lo = 0, hi = 1, fl = sa, fh = signed(b), t = 0.5;
    for (let i = 0, kept = 0; i < ROOT_STEPS; i += 1) {
      t = lo + (hi - lo) * (fl / (fl - fh));
      if (!(t > lo && t < hi)) t = (lo + hi) / 2;
      const value = signed(between(a, b, t));
      if (Math.abs(value) < ROOT_CLOSE) break;
      if ((value >= 0) === (sa >= 0)) {
        lo = t; fl = value;
        if (kept === 1) fh /= 2;
        kept = 1;
      } else {
        hi = t; fh = value;
        if (kept === -1) fl /= 2;
        kept = -1;
      }
    }
    return t;
  };
}

/** The parts of a triangle above a roof. `values` are its corners' heights over it, which the caller knows already. */
function clipRoofHeight(triangle, signed, root, values, depth = 0) {
  const [a, b, c] = triangle, pa = a.position, pb = b.position, pc = c.position;
  const ab = between(pa, pb, 0.5), bc = between(pb, pc, 0.5), ca = between(pc, pa, 0.5);
  const [fa, fb, fc] = values, fab = signed(ab), fbc = signed(bc), fca = signed(ca), middle = signed(between(ab, pc, 1 / 3));
  if (fa >= 0 && fb >= 0 && fc >= 0 && fab >= 0 && fbc >= 0 && fca >= 0 && middle >= 0) return [triangle];
  if (fa < 0 && fb < 0 && fc < 0 && fab < 0 && fbc < 0 && fca < 0 && middle < 0) return [];
  if (depth < 5 && Math.max(apartFrom(pa, pb), apartFrom(pb, pc), apartFrom(pc, pa)) > 0.12) {
    const u = interpolateShapeVertex(a, b, 0.5), v = interpolateShapeVertex(b, c, 0.5), w = interpolateShapeVertex(c, a, 0.5);
    const next = depth + 1;
    return [
      ...clipRoofHeight([a, u, w], signed, root, [fa, fab, fca], next), ...clipRoofHeight([u, b, v], signed, root, [fab, fb, fbc], next),
      ...clipRoofHeight([w, v, c], signed, root, [fca, fbc, fc], next), ...clipRoofHeight([u, v, w], signed, root, [fab, fbc, fca], next),
    ];
  }
  return triangles(clipShapePolygon(triangle, signed, true, root));
}

/**
 * How far a point is out before the nearer gable wall of a volume. Out there its roof only hangs over: whatever passes
 * under it, such as the roof of a lower wing, is in the open. Null for roofs without gables.
 */
function beforeGable({ primitive: p }) {
  if (p.roof?.family !== 'gable') return null;
  const field = createShapeRoofHeightField(p), reach = field.alongHalf + p.thickness / 2;
  return (v) => { const [x, z] = field.local(v[0], v[2]); return Math.abs(field.depthAxis ? z : x) - reach; };
}

/** Parts a piece at the gable walls: what lies before them, and what lies between. */
function splitAtGables(part, before) {
  if (!before || part.length < 3 || part.every((v) => before(v.position) <= 1e-6)) return { before: [], between: part };
  if (part.every((v) => before(v.position) >= -1e-6)) return { before: [part], between: [] };
  return { before: [clipShapePolygon(part, before)], between: clipShapePolygon(part, before, false) };
}

/** Continuous mask evaluated from semantic roof surfaces, never reconstructed from rendered triangles. */
export function createShapeRoofOcclusion(plan, { roofMargin = 0.001, roofs = true } = {}) {
  const neighbors = (plan.neighbors ?? []).flatMap((n) => {
    // Identical overlapping surfaces have one deterministic owner, without double removal.
    if (positionKey(plan.primitive, roofs) === positionKey(n.primitive, roofs) && plan.id < n.id) return [];
    const surface = createShapeRoofSurface(n), outline = surface.outline;
    const bottom = n.curve.samples.map((s) => surface.wall.point(s.distance, shapeBaseTop(n.primitive), n.primitive.thickness / 2));
    const top = n.curve.samples.map((s) => surface.wall.point(s.distance, n.primitive.height - 1e-4, n.primitive.thickness / 2));
    const bounds = [...bottom, ...outline];
    return [{ ...n, surface, planes: convexShapePlanes(outline), wallPlanes: convexShapeWallPlanes(bottom, top),
      coplanar: positionKey(plan.primitive, roofs) === positionKey(n.primitive, roofs),
      before: roofs ? beforeGable(n) : null,
      wallTop: n.primitive.elevation + n.primitive.height,
      minX: Math.min(...bounds.map((v) => v[0])), maxX: Math.max(...bounds.map((v) => v[0])),
      minZ: Math.min(...bounds.map((v) => v[2])), maxZ: Math.max(...bounds.map((v) => v[2])) }];
  });
  /** Whether one plane of the prism has the whole piece on its outer side. */
  function apart(part, planes) {
    for (let k = 0; k < planes.length; k += 1) {
      let i = 0;
      while (i < part.length && planeSide(planes[k], part[i].position) >= 0) i += 1;
      if (i === part.length) return true;
    }
    return false;
  }
  /** Whether a piece lies past one side of a neighbour's box, or under it. Most do, so this comes first and allocates nothing. */
  function beside(part, n) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = -Infinity;
    for (let i = 0; i < part.length; i += 1) {
      const p = part[i].position;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
      if (p[1] > maxY) maxY = p[1];
    }
    return maxX < n.minX || minX > n.maxX || maxZ < n.minZ || minZ > n.maxZ || maxY <= n.primitive.elevation;
  }
  function clip(triangle) {
    let pieces = [triangle];
    for (const n of neighbors) {
      if (pieces.length === 1 && beside(pieces[0], n)) continue;
      pieces = pieces.flatMap((part) => {
        if (beside(part, n) || (apart(part, n.planes) && apart(part, n.wallPlanes))) return [part];
        const under = clipShapePolygon(part, (v) => n.primitive.elevation - v[1]);
        const aboveBase = clipShapePolygon(part, (v) => v[1] - n.primitive.elevation);
        const walls = clipShapePolygon(aboveBase, (v) => n.wallTop - v[1] - 1e-8);
        const roof = clipShapePolygon(aboveBase, (v) => v[1] - n.wallTop);
        const body = n.roofOnly ? { outside: [walls], inside: [] } : splitShapeFootprint(walls, n.wallPlanes);
        if (n.roofReplaced || !roofs) {
          return body.inside.length < 3 ? [part] : [under, ...body.outside, roof].flatMap(triangles);
        }
        const top = splitShapeFootprint(roof, n.planes);
        // Nothing of it is inside the neighbour: leave it whole.
        if (body.inside.length < 3 && top.inside.length < 3) return [part];
        const ends = splitAtGables(top.inside, n.before);
        const kept = [under, ...body.outside, ...top.outside, ...ends.before].flatMap(triangles);
        // Duplicate roof relief belongs to one owner; exterior projections remain visible.
        if (n.coplanar) return kept;
        const over = (v) => v[1] - n.surface.heightAt(v[0], v[2]) - roofMargin, root = surfaceRoot(over);
        return kept.concat(triangles(ends.between).flatMap((t) => clipRoofHeight(t, over, root, t.map((v) => over(v.position)))));
      });
      if (!pieces.length) break;
    }
    return pieces;
  }
  function hidden(points) {
    return neighbors.some((n) => points.every((p) => p[1] >= n.primitive.elevation &&
      (p[1] < n.wallTop ? !n.roofOnly && n.wallPlanes.every((plane) => planeSide(plane, p) <= 0) :
        roofs && !n.roofReplaced && n.planes.every((plane) => planeSide(plane, p) <= 0) && !(n.before?.(p) > 0) && p[1] < n.surface.heightAt(p[0], p[2]) + roofMargin)));
  }
  return { clip, hidden, active: neighbors.length > 0 };
}

export function clipShapeMeshSet(meshes, plan, options) {
  const mask = createShapeRoofOcclusion(plan, options);
  return Object.fromEntries(Object.entries(meshes).map(([slot, mesh]) => [slot, clipShapeRoofMesh(mesh, mask)]));
}

export function clipShapeRoofMesh(mesh, mask) {
  if (!mask.active) return mesh;
  const result = Object.create(mesh);
  result.triangle = (a, b, c, color, uvs, normals) => {
    const triangle = [a, b, c].map((position, i) => ({ position, uv: uvs?.[i], normal: normals?.[i] }));
    for (const part of mask.clip(triangle)) mesh.triangle(...part.map((v) => v.position), color,
      uvs && part.map((v) => v.uv), normals && part.map((v) => v.normal));
  };
  return result;
}
