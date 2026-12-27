import { intersectCurvePaths } from '../curves/CurveIntersections.js';
import { projectPointToCurvePath } from '../curves/CurveProjection.js';
import { openingsClash, pathCrossingGate } from './PathCrossingRule.js';
import { placeShapePoint } from './ShapePaths.js';
import { shapeOpeningPortal } from './ShapeOpenings.js';
import { shapeTraversalHeight } from './ShapeTraversalSurface.js';

export const PATH_GATE_RULE = Object.freeze({
  id: 'path-wall-gate',
  version: 1,
  priority: 30,
  inputs: ['traversal', 'curved-wall'],
  scope: 'host-bounds',
  outputs: ['openings', 'portals', 'collision-gaps'],
  dirtyDomains: ['walls', 'ivy'],
  maxPasses: 1,
  maxOpeningsPerHost: 64,
  keyStrategy: 'host/path/crossing',
  suppression: 'derivation-key',
});

function worldPath(plan) {
  const path = plan.curve.path;
  const transform = (point) => placeShapePoint(plan.primitive, point);
  return {
    ...path,
    points: path.points.map((p) => ({ ...p, position: transform(p.position) })),
    segments: path.segments.map((s) => ({
      ...s,
      ...(s.control ? { control: transform(s.control) } : {}),
      ...(s.center ? { center: transform(s.center) } : {}),
    })),
  };
}

function routeHeight(plan, distance) {
  return shapeTraversalHeight(plan.primitive, plan.mode, plan.steps, distance / plan.curve.length);
}

function proposeGates(wall, path, wallPath, pathCurve) {
  const p = wall.primitive,
    proposals = [];
  const crossings = intersectCurvePaths(wallPath, pathCurve);
  for (let i = 0; i < crossings.length; i++) {
    const a = projectPointToCurvePath(wallPath, crossings[i].point),
      b = projectPointToCurvePath(pathCurve, crossings[i].point);
    const distance = a.pathDistance;
    const gate = pathCrossingGate({
      slant: Math.abs(a.tangent[0] * b.tangent[1] - a.tangent[1] * b.tangent[0]),
      pathWidth: path.primitive.width,
      along: distance,
      wallLength: wall.curve.length,
      closed: wall.curve.closed,
      wallHeight: p.height,
      deck: routeHeight(path, b.pathDistance) - p.elevation,
    });
    if (gate.reason) continue;
    const key = `gate:${wall.id}:${path.id}:${i}`;
    proposals.push({
      id: `auto-gate-${path.id}-${i}`,
      role: 'arch',
      profile: gate.arched ? 'arched' : 'square',
      at: distance / wall.curve.length,
      bottom: gate.bottom,
      width: gate.width,
      height: gate.height,
      derivationKey: key,
      provenance: {
        source: 'auto',
        ruleId: PATH_GATE_RULE.id,
        generatorVersion: PATH_GATE_RULE.version,
        sourceEntityIds: [wall.id, path.id],
        derivationKey: key,
      },
    });
  }
  return proposals;
}

function overlaps(a, b, length, closed) {
  return openingsClash(
    { along: a.at * length, width: a.width },
    { along: b.at * length, width: b.width },
    length,
    closed,
  );
}

/** Detect once, prefer explicit openings, resolve conflicts, then publish shared masks/gameplay. */
export function resolvePathGates(plans, index, byId) {
  const paths = new Map();
  const curve = (plan) => {
    if (!paths.has(plan.id)) paths.set(plan.id, worldPath(plan));
    return paths.get(plan.id);
  };
  return plans.map((plan) => {
    if (plan.primitive.kind !== 'curved-wall') return plan;
    const p = plan.primitive,
      automaticOpenings = [];
    if (p.automaticGates) {
      // The spatial index may return a frozen result; sort a copy.
      const candidates = [...index.queryBounds(plan.bounds, { excludeIds: [plan.id] })].sort();
      for (const id of candidates) {
        const path = byId.get(id);
        if (path?.primitive.kind !== 'traversal') continue;
        for (const opening of proposeGates(plan, path, curve(plan), curve(path))) {
          if (plan.openings.length + automaticOpenings.length >= PATH_GATE_RULE.maxOpeningsPerHost)
            break;
          if (p.suppressed.includes(opening.derivationKey)) continue;
          if (
            [...plan.openings, ...automaticOpenings].some((o) =>
              overlaps(o, opening, plan.curve.length, plan.curve.closed),
            )
          )
            continue;
          automaticOpenings.push(opening);
        }
      }
    }
    const openings = [...plan.openings, ...automaticOpenings];
    return {
      ...plan,
      openings,
      automaticOpenings,
      rpg: {
        ...plan.rpg,
        collisionSlabs: plan.rpg.collisionSlabs.map((s) => ({
          ...s,
          // Keep each slab's own voids (crown embrasures) and add the path gates to them.
          gaps: [...s.gaps, ...automaticOpenings],
        })),
        portals: openings
          .filter((o) => !['window', 'slit'].includes(o.role))
          .map((o) => shapeOpeningPortal(plan, o)),
      },
    };
  });
}
