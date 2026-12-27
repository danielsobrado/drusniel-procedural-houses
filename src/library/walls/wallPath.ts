import { constructionPathFromGesture } from '../../kernel/construction/ConstructionDrawingPath.js';
import { normalizeWall, WALL_LOOK, type Wall } from './Wall';
import type { WallShape } from './drawWall';
import type { GroundPoint } from './wallCurve';

/** A gate of a path that somebody walled up. It is known by its place along the wall, so that others may come and go. */
export interface ShutCrossing {
  readonly wall: string;
  /** Metres from the wall's start. */
  readonly along: number;
}

/** An opening that somebody made out of a path's gate, to keep it. */
export interface PinnedCrossing {
  readonly wall: string;
  readonly opening: string;
}

/** A path trodden over the ground. It opens a gate in every wall it can go through. Plain data. */
export interface WallPath {
  readonly id: string;
  /** Metres. */
  readonly width: number;
  readonly line: Omit<Wall['path'], 'features'>;
  readonly shut: readonly ShutCrossing[];
  readonly pinned: readonly PinnedCrossing[];
}

export const WALL_PATH_LIMITS = { width: [0.6, 4] } as const;

const lines = new WeakMap<WallPath['line'], Wall>();

/** The path as a wall without stones: whatever measures or bends the line of a wall does the same for a path. */
export function pathLine({ id, line }: WallPath): Wall {
  let wall = lines.get(line);
  if (!wall || wall.id !== id) {
    const { style, height, thickness, top } = WALL_LOOK;
    wall = normalizeWall({
      version: 1, id, revision: 1, seed: 1, kind: 'wall', label: 'Path', style: { key: style, version: 1, materials: { stone: null } },
      dimensions: { height, thickness }, top: { style: top, base: height, profile: [] }, path: { ...line, features: [] }, features: []
    });
    lines.set(line, wall);
  }
  return wall;
}

/** The path along the line that `pathLine` gave out and somebody bent. */
export function withPathLine(path: WallPath, { path: { version, type, closed, anchors, segments } }: Wall): WallPath {
  return { ...path, line: { version, type, closed, anchors, segments } };
}

const clampWidth = (width: number): number => Math.min(WALL_PATH_LIMITS.width[1], Math.max(WALL_PATH_LIMITS.width[0], width));

/** A path along a line that was drawn on the ground, or null while it is too short. */
export function drawPath(points: readonly GroundPoint[], { id, shape = 'freehand', width = 1.6 }: { readonly id: string; readonly shape?: WallShape; readonly width?: number }): WallPath | null {
  const line = constructionPathFromGesture(points as GroundPoint[], { shape, id }) as unknown as Wall['path'] | null;
  return line && normalizePath({ id, width, line, shut: [], pinned: [] });
}

const text = (value: unknown): value is string => typeof value === 'string';
const listed = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'object' && entry !== null) : []);

/** Checks a path and fills in what is missing. Throws an error that names a wrong field. */
export function normalizePath(data: unknown): WallPath {
  if (typeof data !== 'object' || data === null) throw new Error('A path must be an object.');
  const { id, width, line, shut, pinned } = data as Partial<Record<keyof WallPath, unknown>>;
  const plain: WallPath = {
    id: id as string,
    width: typeof width === 'number' && Number.isFinite(width) ? clampWidth(width) : 1.6,
    line: line as WallPath['line'],
    shut: listed(shut).flatMap(({ wall, along }) => (text(wall) && typeof along === 'number' && Number.isFinite(along) ? [{ wall, along: Math.round(along * 1000) / 1000 }] : [])),
    pinned: listed(pinned).flatMap(({ wall, opening }) => (text(wall) && text(opening) ? [{ wall, opening }] : []))
  };
  return withPathLine(plain, pathLine(plain));
}
