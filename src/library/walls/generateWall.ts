import { buildConstructionGeometry } from '../../kernel/construction/compile/buildConstructionGeometry.js';
import { createConstructionGroundPatch } from '../../kernel/construction/compile/ConstructionGroundPatch.js';
import { weldGeometry } from '../../kernel/weldGeometry.js';
import { planConstruction } from '../../kernel/construction/planning/ConstructionPlanner.js';
import type { HouseBounds, HouseLevel, HousePart, HouseSlot } from '../HouseMesh';
import type { Wall } from './Wall';
import { findStones } from './stones';
import { wallLine } from './wallCurve';

/**
 * Heights of the land under a wall, as plain data. Rows run towards +z: `values[row * width + column]` is the height at
 * x = (minX + column) * tileSize and z = (minZ + row) * tileSize. A map whose rows run towards -z has to be turned over first.
 */
export interface WallGround {
  /** The first column, counted in tiles and not in metres. */
  readonly minX: number;
  /** The first row, counted in tiles and not in metres. */
  readonly minZ: number;
  readonly width: number;
  readonly height: number;
  /** Metres between two samples. */
  readonly tileSize: number;
  readonly values: Float64Array;
}

/** A few metres of wall. Its key changes when its stones do. */
export interface WallPiece {
  readonly id: string;
  readonly key: string;
  /** Null when the caller said it has the piece with this key. */
  readonly parts: readonly HousePart[] | null;
}

export interface WallStats {
  readonly triangles: number;
  readonly stones: number;
  readonly length: number;
  readonly buildMs: number;
  /** The wall is so long that it could not have all its stones. */
  readonly overBudget: boolean;
}

/** A built wall in metres, Y up. Its numbers count only the pieces that were built this time. */
export interface WallMesh {
  readonly id: string;
  readonly level: HouseLevel;
  readonly pieces: readonly WallPiece[];
  readonly bounds: HouseBounds;
  readonly stats: WallStats;
}

export interface GenerateWallOptions {
  readonly level?: HouseLevel;
  /** Keys of pieces that need not be built again. */
  readonly known?: ReadonlySet<string>;
  /** Left out, the land is flat at y = 0. */
  readonly ground?: WallGround | null;
}

interface PlannedModule {
  readonly id: string;
  readonly contentHash: string;
  readonly placements: readonly unknown[];
  readonly pathInterval: readonly [number, number];
  readonly frame: { readonly origin: readonly [number, number] };
}

interface EncodedMesh {
  readonly attributes: Readonly<Record<string, { readonly array: Float32Array }>>;
  /** Null when every corner has a vertex of its own. */
  readonly index: Uint16Array | Uint32Array | null;
  readonly userData: { readonly constructionMaterialSlot: string };
}

/** Short pieces make an edit quick; long ones make fewer draw calls. */
const PIECE_LENGTH = 6;
const BANDS: Readonly<Record<HouseLevel, string>> = { near: 'near', street: 'near', middle: 'middle', far: 'coarse' };
const SLOTS: Readonly<Record<string, HouseSlot>> = { stone: 'stone', mortar: 'mortar', growth: 'foliage' };

/** Reads the land under a wall and round it. */
export function sampleWallGround(wall: Wall, heightAt: (x: number, z: number) => number, spacing = 1): WallGround {
  const line = wallLine(wall);
  const reach = wall.dimensions.thickness / 2;
  const [xs, zs] = [line.map(({ x }) => x), line.map(({ z }) => z)];
  const bounds = { minX: Math.min(...xs) - reach, maxX: Math.max(...xs) + reach, minZ: Math.min(...zs) - reach, maxZ: Math.max(...zs) + reach };
  return createConstructionGroundPatch(bounds, heightAt, spacing);
}

function groundKey(ground: WallGround | null): string {
  if (!ground) return '';
  let hash = 0x811c9dc5;
  for (const value of ground.values) hash = Math.imul(hash ^ Math.round(value * 1000), 0x01000193);
  return `${ground.minX},${ground.minZ},${ground.tileSize},${hash >>> 0}`;
}

function partOf({ attributes, index, userData }: EncodedMesh, [x, z]: readonly [number, number]): HousePart {
  const positions = (attributes.position as { array: Float32Array }).array;
  // Pieces are built round their own middle. In one frame, moss and dirt run on across their seams.
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] as number) + x;
    positions[i + 2] = (positions[i + 2] as number) + z;
  }
  const welded = weldGeometry({
    positions,
    normals: (attributes.normal as { array: Float32Array }).array,
    uvs: attributes.uv?.array ?? null,
    colors: attributes.color?.array ?? null,
    indices: index
  });
  const slot = SLOTS[userData.constructionMaterialSlot] as HouseSlot;
  return {
    ...welded,
    slot,
    ...(slot === 'stone' ? { stones: findStones(welded.positions, welded.indices) } : {}),
    preset: null,
    region: null,
    component: null,
    occlusion: new Uint8Array(welded.positions.length / 3).fill(255),
    room: null
  };
}

export function generateWall(wall: Wall, { level = 'near', known = new Set(), ground = null }: GenerateWallOptions = {}): WallMesh {
  const started = performance.now();
  const plan = planConstruction(wall, { maxModuleLength: PIECE_LENGTH }) as unknown as {
    readonly modules: readonly PlannedModule[];
    readonly totalLength: number;
    readonly stats: { readonly stoneCount: number; readonly overBudget: boolean };
  };
  const suffix = `${level}|${wall.style.growth ?? 'auto'}|${groundKey(ground)}`;
  const min: [number, number, number] = [Infinity, 0, Infinity];
  const max: [number, number, number] = [-Infinity, 0, -Infinity];
  const reach = wall.dimensions.thickness / 2;
  for (const { x, z } of wallLine(wall)) {
    min[0] = Math.min(min[0], x - reach);
    min[2] = Math.min(min[2], z - reach);
    max[0] = Math.max(max[0], x + reach);
    max[2] = Math.max(max[2], z + reach);
  }
  max[1] = Math.max(wall.top.base, ...wall.top.profile.map(({ height }) => height)) + (wall.top.style === 'crenellated' ? 1 : 0);
  let triangles = 0;
  const pieces = plan.modules.map((module): WallPiece => {
    const key = `${module.contentHash}|${suffix}`;
    if (known.has(key)) return { id: module.id, key, parts: null };
    const [x, z] = module.frame.origin;
    const { meshes } = buildConstructionGeometry({
      record: wall,
      placements: module.placements,
      moduleOrigin: { x, z },
      pathInterval: module.pathInterval,
      lodBand: BANDS[level],
      includeGrowth: level === 'near',
      groundPatch: ground
    }) as unknown as { meshes: readonly EncodedMesh[] };
    const parts = meshes.map((mesh) => partOf(mesh, module.frame.origin));
    triangles += parts.reduce((sum, { indices }) => sum + indices.length / 3, 0);
    return { id: module.id, key, parts };
  });
  if (ground) {
    min[1] = Math.min(...ground.values);
    max[1] += Math.max(...ground.values);
  }
  return {
    id: wall.id,
    level,
    pieces,
    bounds: { min, max },
    stats: { triangles, stones: plan.stats.stoneCount, length: plan.totalLength, buildMs: performance.now() - started, overBudget: plan.stats.overBudget }
  };
}

/** Everything that was built, to hand to `createHouseCollision` or `createHouseWallSegments`. */
export function wallParts({ pieces }: Pick<WallMesh, 'pieces'>): { readonly parts: readonly HousePart[] } {
  return { parts: pieces.flatMap(({ parts }) => parts ?? []) };
}
