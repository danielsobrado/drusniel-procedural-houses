import { constructionPathFromGesture } from '../../kernel/construction/ConstructionDrawingPath.js';
import { normalizeWall, WALL_LOOK, type Wall, type WallLook } from './Wall';
import type { GroundPoint } from './wallCurve';

/** `line`, `circle` and `square` use only the first and the last point; circles and squares run from their middle outward. */
export type WallShape = 'freehand' | 'line' | 'circle' | 'square';

export interface DrawWallOptions {
  /** Lower case letters, digits and dashes; one of a kind among your walls. */
  readonly id: string;
  readonly shape?: WallShape;
  readonly seed?: number;
  readonly look?: Partial<WallLook>;
}

/** A wall along a line that was drawn on the ground, or null while it is too short. One that ends where it began closes. */
export function drawWall(points: readonly GroundPoint[], { id, shape = 'freehand', seed = 1, look = {} }: DrawWallOptions): Wall | null {
  const path = constructionPathFromGesture(points as GroundPoint[], { shape, id }) as unknown as Wall['path'] | null;
  if (!path) return null;
  const { style, height, thickness, top, growth, material } = { ...WALL_LOOK, ...look };
  return normalizeWall({
    version: 1,
    id,
    revision: 1,
    seed,
    kind: 'wall',
    label: 'Wall',
    style: { key: style, version: 1, materials: { stone: material }, growth: growth ? 'auto' : 'none' },
    dimensions: { height, thickness },
    top: { style: top, base: height, profile: [] },
    path,
    features: []
  });
}
