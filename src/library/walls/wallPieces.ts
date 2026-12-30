import { buildConstructionGeometry } from '../../kernel/construction/compile/buildConstructionGeometry.js';
import { planConstruction } from '../../kernel/construction/planning/ConstructionPlanner.js';
import type { Wall } from './Wall';
import type { WallGround } from './generateWall';

/*
 * The two halves of `generateWall`, for an app that streams its walls: it keeps the plan, and builds each piece when it
 * comes near, in the detail that its distance asks for.
 */

export type WallBand = 'near' | 'middle' | 'coarse';

/** One piece of a plan. Pass its `placements` on as they are. */
export interface WallPlanPiece {
  readonly id: string;
  /** Changes when the stones of the piece do. */
  readonly contentHash: string;
  readonly placements: readonly unknown[];
  readonly pathInterval: readonly [number, number];
  readonly frame: { readonly origin: readonly [number, number] };
}

export interface WallPiecePlan {
  readonly modules: readonly WallPlanPiece[];
  readonly totalLength: number;
  readonly stats: { readonly stoneCount: number; readonly overBudget: boolean };
}

export interface WallPieceRequest {
  readonly record: Wall;
  readonly placements: readonly unknown[];
  /** The point that the vertices count from. */
  readonly moduleOrigin: { readonly x: number; readonly z: number };
  readonly pathInterval: readonly [number, number];
  readonly lodBand: WallBand;
  readonly includeGrowth?: boolean;
  /** Only the ivy and moss, for stones that are there already. */
  readonly growthOnly?: boolean;
  /** Left out, the land is flat at y = 0. */
  readonly groundPatch?: WallGround | null;
}

export interface WallPieceMesh {
  readonly attributes: Readonly<Record<string, { readonly array: Float32Array; readonly itemSize: number; readonly normalized: boolean }>>;
  /** Null when every corner has a vertex of its own. */
  readonly index: Uint16Array | Uint32Array | null;
  readonly userData: { readonly constructionMaterialSlot: string };
}

export interface WallPieceGeometry {
  readonly meshes: readonly WallPieceMesh[];
  readonly stats: { readonly totalTriangles: number };
}

/** Every stone of a wall and the pieces they are drawn in. */
export const planWall = planConstruction as unknown as (wall: Wall, options?: { readonly maxModuleLength?: number }) => WallPiecePlan;

/** The vertices of one piece. */
export const buildWallPiece = buildConstructionGeometry as unknown as (request: WallPieceRequest) => WallPieceGeometry;
