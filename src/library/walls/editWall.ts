import { executeConstructionCommand } from '../../kernel/construction/ConstructionCommands.js';
import { resolveAnchorSnap, snapRadiiFor } from '../../kernel/construction/curve/CurveSnapping.js';
import { applyTopEdit, flattenTop } from '../../kernel/construction/masonry/WallTopEdit.js';
import { normalizeWall, type Wall } from './Wall';
import { arcTableOf, nearestOnWall, type GroundPoint } from './wallCurve';

/** Runs one of the kernel's commands on one wall, without a store. */
function run(wall: Wall, command: object): Wall {
  const store = {
    get: () => wall,
    update: (_id: string, next: object) => normalizeWall({ ...next, revision: wall.revision + 1 })
  };
  return (executeConstructionCommand(store, { constructionId: wall.id, ...command }) as unknown as { after: Wall }).after;
}

/** Where a dragged point wants to go: onto another point, a wall, or in line with its neighbours. */
export interface WallSnap {
  readonly kind: string;
  readonly position: readonly [number, number];
  readonly closesLoop?: boolean;
  readonly flattenHandles?: boolean;
}

export interface SnapOptions {
  readonly others?: readonly Wall[];
  /** Metres that one pixel covers at the point, so that the pull feels alike near and far. */
  readonly metresPerPixel?: number;
  /** The snap of the last move, which lets go later than it catches. */
  readonly held?: WallSnap | null;
}

export function snapWallPoint(wall: Wall, anchorId: string, point: GroundPoint, { others = [], metresPerPixel = 0, held = null }: SnapOptions = {}): WallSnap | null {
  return resolveAnchorSnap({
    candidate: point,
    path: wall.path,
    anchorId,
    others: others.filter(({ id }) => id !== wall.id).map(({ id, path }) => ({ constructionId: id, path })),
    enabled: true,
    gridSize: null,
    ...snapRadiiFor(metresPerPixel),
    held
  } as object as Parameters<typeof resolveAnchorSnap>[0]) as unknown as WallSnap | null;
}

/** Moves one point; the curve follows. A snap that closes the loop joins both ends. */
export function moveWallPoint(wall: Wall, anchorId: string, point: GroundPoint, snap: WallSnap | null = null): Wall {
  if (snap?.closesLoop) return run(wall, { type: 'close_path', dropAnchorId: anchorId });
  return run(wall, { type: 'move_anchor', anchorId, position: snap?.position ?? [point.x, point.z], flattenHandles: snap?.flattenHandles === true });
}

/** Bends the curve on one side of a point; the other side follows, so the wall stays smooth. */
export function bendWall(wall: Wall, segmentId: string, end: 'start' | 'end', handle: GroundPoint): Wall {
  return run(wall, { type: 'move_handle', segmentId, which: end, offset: handle });
}

/** A new point on the curve, which keeps its shape. */
export function addWallPoint(wall: Wall, near: GroundPoint): Wall {
  const { spot, t } = nearestOnWall(wall, near);
  return run(wall, { type: 'insert_anchor', segmentId: spot.segmentId, t });
}

/** Takes a point out. Throws when too few would be left. */
export function removeWallPoint(wall: Wall, anchorId: string): Wall {
  return run(wall, { type: 'delete_anchor', anchorId });
}

export function openWallLoop(wall: Wall): Wall {
  return run(wall, { type: 'open_path' });
}

export function moveWall(wall: Wall, dx: number, dz: number): Wall {
  const anchors = wall.path.anchors.map(({ id, position: [x, z] }) => ({ id, position: [x + dx, z + dz] }));
  return normalizeWall({ ...wall, revision: wall.revision + 1, path: { ...wall.path, anchors } });
}

export interface RaiseOptions {
  /** Metres to each side that rise with it. */
  readonly radius?: number;
}

/** Raises the top round one place, or lowers it with a negative `metres`. */
export function raiseWall(wall: Wall, at: GroundPoint, metres: number, { radius = 3 }: RaiseOptions = {}): Wall {
  const table = arcTableOf(wall);
  const top = applyTopEdit(wall, table, { centre: nearestOnWall(wall, at).along, direction: Math.sign(metres), radius, step: Math.abs(metres) });
  return top ? normalizeWall({ ...wall, revision: wall.revision + 1, top }) : wall;
}

/** Forgets every rise and dip, and keeps the mean height. */
export function levelWallTop(wall: Wall): Wall {
  const { base } = flattenTop(wall, arcTableOf(wall));
  return normalizeWall({ ...wall, revision: wall.revision + 1, top: { ...wall.top, base, profile: [] } });
}
