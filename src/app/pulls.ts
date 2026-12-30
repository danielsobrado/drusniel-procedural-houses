import type { Ray } from 'three/webgpu';
import type { PartMove, PartTurn } from '../library/index';
import type { Project } from './Project';
import { jointAt, pulledTo, pullHandle, sizeText, type Edge, type SizeHandle } from './resize';

type Triple = readonly [number, number, number];

/** What a pull has come to. */
export interface PullStep {
  /** The project as it was when the pull came back to where it began. */
  readonly project: Project;
  /** Where the grip is now. */
  readonly at: Triple;
  readonly text: string;
  readonly conflict: string | null;
  /** Where it meets something. */
  readonly line: Edge | null;
}

/** Follows a finger, given its line of sight. Null when that asks for nothing new. */
export type Puller = (sight: Ray, joins: boolean) => PullStep | null;

/** How far along an axis the point nearest to a line of sight lies, metres. Null when it looks straight down the axis. */
export function alongAxis({ origin, direction }: Ray, at: Triple, axis: Triple): number | null {
  const [ox, oy, oz] = [at[0] - origin.x, at[1] - origin.y, at[2] - origin.z];
  const slant = axis[0] * direction.x + axis[1] * direction.y + axis[2] * direction.z;
  const spread = 1 - slant * slant;
  return spread < 1e-4 ? null : (slant * (ox * direction.x + oy * direction.y + oz * direction.z) - (ox * axis[0] + oy * axis[1] + oz * axis[2])) / spread;
}

/** Nearer to the horizon a finger's breadth would be many metres of ground. */
const HORIZON = -0.04;

/** Where a line of sight meets the ground at a height. Null near the horizon. */
export function onGround({ origin, direction }: Ray, y: number): readonly [number, number] | null {
  if (direction.y > HORIZON) return null;
  const far = (y - origin.y) / direction.y;
  return [origin.x + direction.x * far, origin.z + direction.z * far];
}

/** Pulls one size along the axis of its grip. */
export function linePuller(project: Project, handle: SizeHandle, start: Ray): Puller {
  const from = alongAxis(start, handle.at, handle.axis) ?? 0;
  let wanted = handle.value;
  return (sight, joins) => {
    const now = alongAxis(sight, handle.at, handle.axis);
    const next = now === null ? wanted : pulledTo(handle, now - from, joins);
    if (next === wanted) return null;
    wanted = next;
    const { project: made, value, conflict } = pullHandle(project, handle, next);
    const way = (value - handle.value) * handle.rate;
    return {
      project: value === handle.value ? project : made, conflict, text: sizeText(handle, value, conflict), line: conflict ? null : jointAt(handle, value)?.line ?? null,
      at: [handle.at[0] + handle.axis[0] * way, handle.at[1] + handle.axis[1] * way, handle.at[2] + handle.axis[2] * way]
    };
  };
}

/** A ring is pulled out of its middle, where the finger took hold of it. */
export function ringHandle(handle: SizeHandle, middle: Triple, sight: Ray, points: readonly Triple[]): SizeHandle {
  const away = (point: Triple): number => {
    const [x, y, z] = [point[0] - sight.origin.x, point[1] - sight.origin.y, point[2] - sight.origin.z];
    const along = x * sight.direction.x + y * sight.direction.y + z * sight.direction.z;
    return Math.hypot(x - sight.direction.x * along, y - sight.direction.y * along, z - sight.direction.z * along);
  };
  const at = points.reduce((nearest, point) => (away(point) < away(nearest) ? point : nearest));
  const [x, z] = [at[0] - middle[0], at[2] - middle[2]];
  const out = Math.hypot(x, z) || 1;
  return { ...handle, at, axis: [x / out, 0, z / out] };
}

/** What the label at the cross says. */
export function moveText([x, z]: readonly [number, number], [x0, z0]: readonly [number, number], reason: string | null = null): string {
  const far = Math.hypot(x - x0, z - z0);
  return `${far < 0.005 ? 'Move' : `Moved ${far.toFixed(1)} m`}${reason ? ` · ${reason.replace(/\.$/u, '')}` : ''}`;
}

/** Moves a building over the ground. */
export function groundPuller(project: Project, move: PartMove, start: Ray): Puller {
  const from = onGround(start, move.at[1]);
  let wanted = '';
  return (sight, joins) => {
    const now = onGround(sight, move.at[1]);
    if (!from || !now) return null;
    const asked = [move.value[0] + now[0] - from[0], move.value[1] + now[1] - from[1]] as const;
    // A tenth of a metre is the least that counts.
    const key = `${Math.round(asked[0] * 10)} ${Math.round(asked[1] * 10)} ${joins}`;
    if (key === wanted) return null;
    wanted = key;
    return groundStep(project, move, asked, joins);
  };
}

export function groundStep(project: Project, move: PartMove, asked: readonly [number, number], joins: boolean): PullStep {
  const { edits, value, conflict, joint } = move.pull(asked, joins);
  const [x, z] = [value[0] - move.value[0], value[1] - move.value[1]];
  return {
    project: x === 0 && z === 0 ? project : { ...project, edits }, conflict, line: joint?.line ?? null,
    at: [move.at[0] + x, move.at[1], move.at[2] + z], text: moveText(value, move.value, conflict ?? joint?.label ?? null)
  };
}

/** What the label at the rotate grip says. */
export function turnText(degrees: number, reason: string | null = null): string {
  return `${Math.abs(degrees) < 0.5 ? 'Rotate' : `Rotated ${Math.round(degrees)}°`}${reason ? ` · ${reason.replace(/\.$/u, '')}` : ''}`;
}

/** Rotates a building around its centre on the ground. */
export function turnPuller(project: Project, turn: PartTurn, start: Ray): Puller {
  const from = onGround(start, turn.centre[1]);
  const [cx, cy, cz] = turn.centre;
  const radius = Math.hypot(turn.at[0] - cx, turn.at[2] - cz) || 1;
  const startAngle = from ? Math.atan2(from[0] - cx, from[1] - cz) : Math.atan2(turn.at[0] - cx, turn.at[2] - cz);
  const baseHandleAngle = Math.atan2(turn.at[0] - cx, turn.at[2] - cz);
  let wanted = '';
  return (sight, joins) => {
    const now = onGround(sight, cy);
    if (!now) return null;
    const angle = Math.atan2(now[0] - cx, now[1] - cz);
    const deltaDeg = ((angle - startAngle) * 180) / Math.PI;
    const asked = turn.value + deltaDeg;
    const key = `${Math.round(asked)} ${joins}`;
    if (key === wanted) return null;
    wanted = key;
    return turnStep(project, turn, asked, joins, baseHandleAngle, radius);
  };
}

export function turnStep(
  project: Project,
  turn: PartTurn,
  asked: number,
  joins: boolean,
  baseHandleAngle = Math.atan2(turn.at[0] - turn.centre[0], turn.at[2] - turn.centre[2]),
  radius = Math.hypot(turn.at[0] - turn.centre[0], turn.at[2] - turn.centre[2]) || 1
): PullStep {
  const { edits, value, conflict } = turn.pull(asked, joins);
  const deltaRad = ((value - turn.value) * Math.PI) / 180;
  const nextAngle = baseHandleAngle + deltaRad;
  const [cx, cy, cz] = turn.centre;
  return {
    project: value === turn.value ? project : { ...project, edits },
    conflict,
    line: null,
    at: [cx + Math.sin(nextAngle) * radius, cy, cz + Math.cos(nextAngle) * radius],
    text: turnText(value, conflict)
  };
}
