import { normalizeConstructionRecord } from '../../kernel/construction/ConstructionSchema.js';
import { CONSTRUCTION_STYLES } from '../../kernel/construction/masonry/ConstructionStyleCatalog.js';

/** How the stones are cut and laid. */
export type WallStyle = 'glade-sandstone' | 'rounded-fieldstone' | 'coursed-rubble' | 'soft-limestone-rubble' | 'ashlar' | 'random-rubble' | 'dry-stone';
export type WallTopStyle = 'flat' | 'irregular' | 'crenellated' | 'ruined';
export type WallOpeningKind = 'door' | 'window' | 'arch' | 'gate';
export type WallOpeningProfile = 'round' | 'segmental' | 'pointed' | 'flat';

export interface WallAnchor {
  readonly id: string;
  /** X and Z in metres. */
  readonly position: readonly [number, number];
}

/** A cubic curve between two anchors. The handles are offsets from their own anchor. */
export interface WallSegment {
  readonly id: string;
  readonly startAnchorId: string;
  readonly endAnchorId: string;
  readonly startHandle: readonly [number, number];
  readonly endHandle: readonly [number, number];
}

/** Things on a wall are placed by segment and share of its length, so moving one point does not slide the rest. */
export interface WallSpot {
  readonly segmentId: string;
  /** 0 at the segment's start, 1 at its end. */
  readonly arcFraction: number;
}

export interface WallOpening extends WallSpot {
  readonly id: string;
  readonly kind: WallOpeningKind | 'tower' | 'breach';
  readonly width: number;
  readonly height: number;
  /** Metres from the ground to its foot. */
  readonly sill: number;
  readonly profile: WallOpeningProfile;
  /** Framed with cut stones. */
  readonly dressed: boolean;
  /** Windows of one group share a frame. */
  readonly group: string | null;
}

/** Everything that decides a wall. Plain data: the same wall always gives the same stones. */
export interface Wall {
  readonly version: 1;
  readonly id: string;
  readonly revision: number;
  readonly seed: number;
  readonly kind: 'wall' | 'building';
  readonly label: string;
  readonly style: {
    readonly key: WallStyle;
    readonly version: number;
    /** Material preset ids, or null for the style's own stone. */
    readonly materials: { readonly stone: string | null; readonly mortar: string | null; readonly roof: string | null };
    /** Ivy, moss and flowers at the foot, for the styles that have them. */
    readonly growth?: 'auto' | 'none';
  };
  readonly dimensions: { readonly height: number; readonly thickness: number };
  readonly top: {
    readonly style: WallTopStyle;
    readonly base: number;
    /** Heights that were raised or lowered by hand. */
    readonly profile: readonly (WallSpot & { readonly height: number })[];
  };
  readonly path: {
    readonly version: 2;
    readonly type: 'cubicBezier';
    readonly closed: boolean;
    readonly anchors: readonly WallAnchor[];
    readonly segments: readonly WallSegment[];
    readonly features: readonly WallOpening[];
  };
  readonly features: readonly WallOpening[];
}

/** What a wall is made of, before anybody says where it runs. */
export interface WallLook {
  readonly style: WallStyle;
  readonly height: number;
  readonly thickness: number;
  readonly top: WallTopStyle;
  readonly growth: boolean;
  /** A stone or wall material, or null for the style's own. */
  readonly material: string | null;
}

export const WALL_LOOK: WallLook = { style: 'glade-sandstone', height: 2.6, thickness: 0.7, top: 'irregular', growth: true, material: null };

export const WALL_LIMITS = { height: [0.6, 12], thickness: [0.3, 2.5] } as const;

export const WALL_STYLES: readonly { readonly id: WallStyle; readonly label: string }[] =
  Object.values(CONSTRUCTION_STYLES as unknown as Record<string, { key: WallStyle; label: string }>).map(({ key, label }) => ({ id: key, label }));

const rounded = (value: unknown): unknown => (typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value);

/** Checks a wall and fills in what is missing. Throws an error that names a wrong field. */
export function normalizeWall(data: unknown): Wall {
  // Tenths of a millimetre are enough, and keep files and links short.
  const wall = normalizeConstructionRecord(JSON.parse(JSON.stringify(data, (_key, value) => rounded(value)))) as unknown as Wall;
  if ((wall.path.type as string) !== 'cubicBezier') throw new Error('A wall needs a curved path.');
  return wall;
}

export function serializeWalls(walls: readonly Wall[]): string {
  return `${JSON.stringify({ format: 'drusniel-walls', version: 1, walls }, null, 2)}\n`;
}

export function parseWalls(text: string): Wall[] {
  const data = JSON.parse(text) as { format?: unknown; version?: unknown; walls?: unknown };
  if (data.format !== 'drusniel-walls' || data.version !== 1 || !Array.isArray(data.walls)) throw new Error('This file holds no walls.');
  return data.walls.map(normalizeWall);
}

export function wallLook({ style, dimensions, top }: Wall): WallLook {
  return { style: style.key, ...dimensions, top: top.style, growth: style.growth !== 'none', material: style.materials.stone };
}

/** Dresses a wall anew where it stands. A top that was shaped by hand keeps its shape. */
export function withWallLook(wall: Wall, look: Partial<WallLook>): Wall {
  const next = { ...wallLook(wall), ...look };
  const { height, thickness } = next;
  const rise = height - wall.dimensions.height;
  return normalizeWall({
    ...wall,
    revision: wall.revision + 1,
    style: { ...wall.style, key: next.style, growth: next.growth ? 'auto' : 'none', materials: { ...wall.style.materials, stone: next.material } },
    dimensions: { height, thickness },
    top: {
      style: next.top,
      base: Math.max(0.5, wall.top.base + rise),
      profile: wall.top.profile.map((point) => ({ ...point, height: Math.min(30, Math.max(0.5, point.height + rise)) }))
    }
  });
}
