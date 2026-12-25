import { applyCutFeatures } from '../../kernel/construction/ConstructionCutFeatures.js';
import { cutFeatureStyle, resolveCutStroke } from '../../kernel/construction/ConstructionCutStroke.js';
import { normalizeWall, type Wall, type WallOpening, type WallOpeningKind, type WallOpeningProfile } from './Wall';
import { arcTableOf, nearestOnWall, wallHeightAt, type GroundPoint } from './wallCurve';

export interface OpeningLook {
  /** Left out, a line across a wall makes an arch and one that stops at it a door. */
  readonly kind?: WallOpeningKind;
  readonly profile?: WallOpeningProfile;
  readonly dressed?: boolean;
}

interface Cut {
  readonly constructionId: string;
  readonly segmentId: string;
  readonly arcFraction: number;
  readonly kind: 'arch' | 'door';
  readonly width: number;
  readonly height: number;
}

const WIDTHS: Readonly<Record<WallOpeningKind, number>> = { arch: 2.2, gate: 2.8, door: 1.3, window: 0.9 };
const HEADROOM = 0.3;

function carve(wall: Wall, cuts: readonly Cut[], look: OpeningLook): Wall {
  const { kind, profile = 'round', dressed = true } = look;
  const { record } = applyCutFeatures(wall, cuts, {
    arcTable: arcTableOf(wall),
    // The kernel lets a line's shape limit the kind. Here the kind that was asked for wins.
    styleFor: (cut: Cut) => cutFeatureStyle(kind ? { ...cut, kind: kind === 'arch' || kind === 'gate' ? 'arch' : 'door' } : cut, { kind: kind ?? null, profile, dressed } as object)
  } as object);
  return normalizeWall({ ...(record as object), revision: wall.revision + 1 });
}

/** Carves every wall that a line drawn on the ground crosses or stops at. Walls it misses come back as they were. */
export function carveWalls(walls: readonly Wall[], stroke: readonly GroundPoint[], look: OpeningLook = {}): readonly Wall[] {
  if (stroke.length < 2) return walls;
  const cuts = resolveCutStroke(stroke as GroundPoint[], walls as Wall[], {
    arcTableFor: (id: string) => arcTableOf(walls.find((wall) => wall.id === id) as Wall),
    heightAt: (wall: Wall, along: number) => wallHeightAt(wall, along),
    ...(look.kind ? { archWidth: WIDTHS[look.kind], doorWidth: WIDTHS[look.kind] } : {})
  } as object) as unknown as Cut[];
  if (cuts.length === 0) return walls;
  return walls.map((wall) => {
    const own = cuts.filter(({ constructionId }) => constructionId === wall.id);
    return own.length === 0 ? wall : carve(wall, own, look);
  });
}

/** Puts one opening where somebody pointed at the wall. `y` is where a window's middle goes. */
export function openWall(wall: Wall, point: GroundPoint & { readonly y?: number }, look: OpeningLook & { readonly kind: WallOpeningKind }): Wall {
  const { spot, along } = nearestOnWall(wall, point);
  const crown = wallHeightAt(wall, along);
  const width = Math.min(WIDTHS[look.kind], Math.max(0.4, crown * 0.9));
  const height = Math.max(0.6, Math.min(crown - HEADROOM, crown * 0.78));
  const before = new Set(wall.features.map(({ id }) => id));
  const carved = carve(wall, [{ constructionId: wall.id, ...spot, kind: 'arch', width, height }], look);
  if (look.kind !== 'window' || point.y === undefined) return carved;
  const tall = Math.min(1.2, crown * 0.4);
  const sill = Math.max(0.25, Math.min(crown - HEADROOM - tall, point.y - tall / 2));
  return changeOpenings(carved, (openings) => openings.map((opening) => (before.has(opening.id) ? opening : { ...opening, height: tall, sill })));
}

export function changeOpenings(wall: Wall, change: (openings: readonly WallOpening[]) => readonly WallOpening[]): Wall {
  const features = change(wall.features);
  return normalizeWall({ ...wall, revision: wall.revision + 1, features, path: { ...wall.path, features } });
}
