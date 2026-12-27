import { intersectCubicBezierPaths } from '../../kernel/construction/curve/CubicBezierPath.js';
import { distanceAlongWall, openingsClash, pathCrossingGate, PATH_CROSSING_RULE } from '../../kernel/workshop/shapes/PathCrossingRule.js';
import { changeOpenings } from './carveWall';
import type { Wall, WallOpening } from './Wall';
import { arcTableOf, nearestOnWall, wallHeightAt, wallLength, wallLine, type GroundPoint } from './wallCurve';
import { pathLine, type WallPath } from './wallPath';

/**
 * What became of a place where a path meets a wall.
 * - `open`: the path cut a gate, which goes and moves with it.
 * - `pinned`: somebody kept that gate; it is an opening of the wall now.
 * - `own`: an opening was there already, and the path goes through it.
 * - `shut`: somebody walled the gate up.
 * - `refused`: no gate fits, for the `reason`.
 */
export type CrossingState = 'open' | 'pinned' | 'own' | 'shut' | 'refused';

/** Too slanted, too wide, too near the wall's end, too low, another opening in the way, or touching without going through. */
export type CrossingReason = 'slant' | 'wide' | 'end' | 'height' | 'taken' | 'touch';

export interface PathCrossing extends GroundPoint {
  /** Names it while the picture is looked at. It may change when a line is changed. */
  readonly id: string;
  readonly path: string;
  readonly wall: string;
  /** Metres from the wall's start. */
  readonly along: number;
  readonly state: CrossingState;
  readonly reason: CrossingReason | null;
  /** The opening that the path made or uses. */
  readonly opening: WallOpening | null;
}

/** Walls and the paths among them. */
export interface WallPlan {
  readonly walls: readonly Wall[];
  readonly paths: readonly WallPath[];
}

interface Hit extends GroundPoint {
  readonly along: number;
  readonly slant: number;
}

/** A shut gate is found again this near to where it was. */
const SAME_PLACE = 0.6;
const HEIGHTS = [-1, -0.5, 0, 0.5, 1];
/** An opening below this is walked through, not looked through. */
const STEP = 0.3;

const met = new WeakMap<WallPath['line'], WeakMap<Wall['path'], readonly Hit[]>>();

/** Where the middle line of a path crosses that of a wall, from the wall's start on. */
function hitsOf(path: WallPath, wall: Wall): readonly Hit[] {
  let known = met.get(path.line);
  if (!known) met.set(path.line, known = new WeakMap());
  let hits = known.get(wall.path);
  if (!hits) {
    const line = pathLine(path);
    // Both distances come from the crossing itself; searching for the nearest place on a curve is a hand's breadth coarser.
    const found = intersectCubicBezierPaths(line.path, wall.path) as unknown as readonly { readonly leftDistance: number; readonly rightDistance: number }[];
    hits = found.map(({ leftDistance, rightDistance }) => {
      const across = arcTableOf(wall).frameAt(rightDistance);
      const over = arcTableOf(line).frameAt(leftDistance);
      return { x: across.x, z: across.z, along: rightDistance, slant: Math.abs(across.normalX * over.normalZ - across.normalZ * over.normalX) };
    }).sort((a, b) => a.along - b.along);
    known.set(wall.path, hits);
  }
  return hits;
}

/** Where a path lies on a wall that it never crosses. */
function touchOf(path: WallPath, wall: Wall): Hit | null {
  let best: Hit | null = null;
  let nearest = wall.dimensions.thickness / 2;
  for (const { x, z } of wallLine(pathLine(path))) {
    const { along, distance } = nearestOnWall(wall, { x, z });
    if (distance >= nearest) continue;
    nearest = distance;
    best = { x, z, along, slant: 0 };
  }
  return best;
}

interface Taken {
  readonly along: number;
  readonly width: number;
  readonly opening: WallOpening;
  readonly passable: boolean;
}

/** Every place where a path meets a wall, and what becomes of it. Openings made by hand come first, then the paths in their order. */
export function pathCrossings(walls: readonly Wall[], paths: readonly WallPath[]): PathCrossing[] {
  if (paths.length === 0) return [];
  return walls.flatMap((wall) => {
    const table = arcTableOf(wall);
    const length = wallLength(wall);
    const { closed } = wall.path;
    const taken: Taken[] = wall.features.map((opening) =>
      ({ along: table.toArc(opening.segmentId, opening.arcFraction), width: opening.width, opening, passable: opening.sill < STEP }));
    return paths.flatMap((path) => {
      const hits = hitsOf(path, wall);
      const touch = hits.length === 0 ? touchOf(path, wall) : null;
      const shut = path.shut.filter((one) => one.wall === wall.id);
      return (touch ? [touch] : hits).map(({ x, z, along, slant }, index): PathCrossing => {
        const place = { id: `${wall.id} ${path.id} ${index}`, path: path.id, wall: wall.id, along, x, z, reason: null, opening: null };
        if (touch) return { ...place, state: 'refused', reason: 'touch' };
        const through = taken.find((one) => one.passable && distanceAlongWall(one.along, along, length, closed) < one.width / 2);
        if (through) return { ...place, state: path.pinned.some((pin) => pin.wall === wall.id && pin.opening === through.opening.id) ? 'pinned' : 'own', opening: through.opening };
        if (shut.some((one) => distanceAlongWall(one.along, along, length, closed) < SAME_PLACE)) return { ...place, state: 'shut' };
        const half = (path.width / Math.max(slant, PATH_CROSSING_RULE.minSlant)) / 2;
        const heights = HEIGHTS.map((share) => wallHeightAt(wall, closed ? (along + share * half + length) % length : Math.min(length, Math.max(0, along + share * half))));
        const gate = pathCrossingGate({ slant, pathWidth: path.width, along, wallLength: length, closed, wallHeight: Math.min(...heights) });
        if (gate.reason !== undefined) return { ...place, state: 'refused', reason: gate.reason as CrossingReason };
        if (taken.some((one) => openingsClash(one, { along, width: gate.width }, length, closed))) return { ...place, state: 'refused', reason: 'taken' };
        const opening: WallOpening = {
          id: `${path.id}-gate-${index}`, kind: 'gate', ...table.fromArc(along), width: gate.width, sill: 0, group: null,
          // A low wall has no room for masonry overhead, so it opens to the sky.
          height: gate.arched ? gate.height : Math.max(...heights) + 1, profile: gate.arched ? 'round' : 'flat', dressed: gate.arched
        };
        taken.push({ along, width: gate.width, opening, passable: true });
        return { ...place, state: 'open', opening };
      });
    });
  });
}

const cut = new WeakMap<Wall, { readonly key: string; readonly wall: Wall }>();

/** The walls with the gates that paths cut into them. A wall that no path opens comes back as it was, and an unchanged one as the same object. */
export function wallsWithGates(walls: readonly Wall[], crossings: readonly PathCrossing[]): readonly Wall[] {
  if (crossings.length === 0) return walls;
  return walls.map((wall) => {
    const gates = crossings.flatMap(({ wall: id, state, opening }) => (id === wall.id && state === 'open' && opening ? [opening] : []));
    if (gates.length === 0) return wall;
    const key = JSON.stringify(gates);
    let known = cut.get(wall);
    if (known?.key !== key) cut.set(wall, known = { key, wall: changeOpenings(wall, (openings) => [...openings, ...gates]) });
    return known.wall;
  });
}

const swap = <T extends { readonly id: string }>(list: readonly T[], next: T): T[] => list.map((entry) => (entry.id === next.id ? next : entry));

function pathOf({ paths }: WallPlan, { path }: PathCrossing): WallPath {
  const found = paths.find(({ id }) => id === path);
  if (!found) throw new Error('This crossing belongs to no path of the plan.');
  return found;
}

/** Makes an opening of the wall out of a path's gate. It stays when the path moves or goes. */
export function pinCrossing(plan: WallPlan, crossing: PathCrossing): WallPlan {
  const wall = plan.walls.find(({ id }) => id === crossing.wall);
  if (!wall || crossing.state !== 'open' || !crossing.opening) return plan;
  const path = pathOf(plan, crossing);
  const used = new Set(wall.features.map(({ id }) => id));
  let number = 1;
  while (used.has(`kept-gate-${number}`)) number += 1;
  const opening = { ...crossing.opening, id: `kept-gate-${number}` };
  return {
    walls: swap(plan.walls, changeOpenings(wall, (openings) => [...openings, opening])),
    paths: swap(plan.paths, { ...path, pinned: [...path.pinned, { wall: wall.id, opening: opening.id }] })
  };
}

/** Walls a path's gate up, also one that was kept. */
export function shutCrossing(plan: WallPlan, crossing: PathCrossing): WallPlan {
  if (crossing.state !== 'open' && crossing.state !== 'pinned') return plan;
  const free = crossing.state === 'pinned' ? restoreCrossing(plan, crossing) : plan;
  const path = pathOf(free, crossing);
  return { ...free, paths: swap(free.paths, { ...path, shut: [...path.shut, { wall: crossing.wall, along: crossing.along }] }) };
}

/** Forgets what somebody decided about a crossing, so that it follows its path again. */
export function restoreCrossing(plan: WallPlan, { opening, ...crossing }: PathCrossing): WallPlan {
  const path = pathOf(plan, { opening, ...crossing });
  const wall = plan.walls.find(({ id }) => id === crossing.wall);
  if (!wall) return plan;
  if (crossing.state === 'pinned' && opening) {
    return {
      walls: swap(plan.walls, changeOpenings(wall, (openings) => openings.filter(({ id }) => id !== opening.id))),
      paths: swap(plan.paths, { ...path, pinned: path.pinned.filter((pin) => pin.wall !== wall.id || pin.opening !== opening.id) })
    };
  }
  if (crossing.state !== 'shut') return plan;
  const away = (one: { readonly along: number }): number => distanceAlongWall(one.along, crossing.along, wallLength(wall), wall.path.closed);
  return { ...plan, paths: swap(plan.paths, { ...path, shut: path.shut.filter((one) => one.wall !== wall.id || away(one) >= SAME_PLACE) }) };
}

/**
 * Keeps every decision with its own crossing after lines were changed. Crossings before and after are paired by path, wall and the
 * nearest place along the wall, so a new one further up takes nothing from the others. What lost its crossing is forgotten.
 */
export function followCrossings(before: WallPlan, after: WallPlan): WallPlan {
  let changed = false;
  const paths = after.paths.map((path) => {
    const old = before.paths.find(({ id }) => id === path.id);
    if (!old || (path.shut.length === 0 && path.pinned.length === 0)) return path;
    const shut = path.shut.flatMap((one) => {
      const [was, is] = [before, after].map(({ walls }) => walls.find(({ id }) => id === one.wall));
      if (!was || !is) return [];
      if (was.path === is.path && old.line === path.line) return [one];
      const along = followed(hitsOf(old, was), hitsOf(path, is), one.along, wallLength(is), is.path.closed);
      return along === null ? [] : [{ ...one, along }];
    });
    const pinned = path.pinned.filter((pin) => after.walls.some(({ id, features }) => id === pin.wall && features.some((opening) => opening.id === pin.opening)));
    if (pinned.length === path.pinned.length && shut.length === path.shut.length && shut.every((one, i) => one === path.shut[i])) return path;
    changed = true;
    return { ...path, shut, pinned };
  });
  return changed ? { ...after, paths } : after;
}

/** Where the crossing at `along` went. */
function followed(before: readonly Hit[], after: readonly Hit[], along: number, length: number, closed: boolean): number | null {
  const pairs = before.flatMap((was, i) => after.map((is, k) => ({ i, k, away: distanceAlongWall(was.along, is.along, length, closed) })));
  pairs.sort((a, b) => a.away - b.away);
  const [left, right] = [new Set<number>(), new Map<number, number>()];
  for (const { i, k } of pairs) {
    if (right.has(i) || left.has(k)) continue;
    right.set(i, k);
    left.add(k);
  }
  let nearest = SAME_PLACE;
  let found: number | null = null;
  before.forEach((was, i) => {
    const away = distanceAlongWall(was.along, along, length, closed);
    if (away >= nearest) return;
    nearest = away;
    found = after[right.get(i) ?? -1]?.along ?? null;
  });
  return found;
}

/** Metres from a place to the nearest path's edge; negative on it. */
export function distanceToPaths(paths: readonly WallPath[]): (x: number, z: number) => number {
  const known = paths.map((path) => {
    const points = wallLine(pathLine(path));
    const xs = points.map(({ x }) => x);
    const zs = points.map(({ z }) => z);
    return { points, half: path.width / 2, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const };
  });
  return (x, z) => {
    let nearest = Infinity;
    for (const { points, half, box: [x0, x1, z0, z1] } of known) {
      const outside = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) - half;
      if (outside >= nearest) continue;
      for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1] as GroundPoint;
        const b = points[i] as GroundPoint;
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const share = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        nearest = Math.min(nearest, Math.hypot(x - a.x - dx * share, z - a.z - dz * share) - half);
      }
    }
    return nearest;
  };
}
