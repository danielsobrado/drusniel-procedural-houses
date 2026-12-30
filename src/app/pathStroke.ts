import { distanceToPaths, drawPath, nearestOnWall, pathLine, pointOnWall, type GroundPoint, type WallPath, type WallShape } from '../library/walls/index';

/** A door at the foot of a house and the way out of it. */
export interface DoorPlace extends GroundPoint {
  readonly outX: number;
  readonly outZ: number;
}

export interface TraceOptions {
  readonly id: string;
  readonly shape: WallShape;
  readonly width: number;
  readonly doors: readonly DoorPlace[];
  readonly others: readonly WallPath[];
  /** Metres within which an end jumps to a door or another path; 0 leaves it where it was drawn. */
  readonly reach: number;
}

/** How far before a door a path turns to face it, and how near it goes. */
const FACING = 1.7;
const DOORSTEP = 0.3;

const between = (a: GroundPoint, b: GroundPoint): number => Math.hypot(a.x - b.x, a.z - b.z);
const before = ({ x, z, outX, outZ }: DoorPlace, metres: number): GroundPoint => ({ x: x + outX * metres, z: z + outZ * metres });

/** Where a stroke's last point goes, and what it has to pass on the way. */
function arrival(end: GroundPoint, { doors, others, reach }: TraceOptions): { readonly door: DoorPlace } | { readonly at: GroundPoint } | null {
  if (reach <= 0) return null;
  const [door] = doors.filter((one) => Math.min(between(one, end), between(before(one, DOORSTEP), end)) < reach).sort((a, b) => between(a, end) - between(b, end));
  if (door) return { door };
  let best: GroundPoint | null = null;
  let nearest = reach;
  for (const path of others) {
    if (distanceToPaths([path])(end.x, end.z) >= nearest) continue;
    const line = pathLine(path);
    const { spot, distance } = nearestOnWall(line, end);
    if (distance >= nearest) continue;
    nearest = distance;
    const { x, z } = pointOnWall(line, spot);
    best = { x, z };
  }
  return best && { at: best };
}

function withEnd(points: readonly GroundPoint[], options: TraceOptions): GroundPoint[] {
  const end = points.at(-1);
  const goal = end && arrival(end, options);
  if (!goal) return [...points];
  if ('at' in goal) return [...points.slice(0, -1), goal.at];
  const { door } = goal;
  const way = points.filter((point) => between(point, door) > FACING * 1.2);
  // A straight line stays straight, and a short stroke has no room to turn.
  return way.length === 0 || options.shape === 'line' ? [...points.slice(0, -1), before(door, DOORSTEP)] : [...way, before(door, FACING), before(door, DOORSTEP)];
}

/** The path that a stroke makes, or null while it is too short. Its ends go to a door or join another path when they come near. */
export function tracePath(stroke: readonly GroundPoint[], options: TraceOptions): WallPath | null {
  const { id, shape, width } = options;
  if (stroke.length < 2) return null;
  const points = shape === 'circle' || shape === 'square' ? [...stroke] : withEnd(withEnd([...stroke].reverse(), options).reverse(), options);
  return drawPath(points, { id, shape, width });
}

/** The topmost path under a place on the ground. */
export function pathAt(paths: readonly WallPath[], { x, z }: GroundPoint, slack: number): WallPath | null {
  return [...paths].reverse().find((path) => distanceToPaths([path])(x, z) < slack) ?? null;
}
