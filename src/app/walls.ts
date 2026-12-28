import { LAB, type WallExample } from '../config/labConfig';
import {
  drawPath, drawTerrace, drawWall, footOnTerraces, terraceLand, terraceSteps, normalizePath, normalizeWall, openWall, pathCrossings, wallsWithGates, WALL_LIMITS, WALL_STYLES,
  type PathCrossing, type Terrace, type Wall, type WallLook, type WallPath
} from '../library/walls/index';

import { FLAT_LAND, type Land } from './land';

/** The walls of a project, and what the next one will look like. */
export interface WallsLook {
  readonly list: readonly Wall[];
  /** They open gates in the walls they cross. The walls of the list are without these. */
  readonly paths: readonly WallPath[];
  /** Ground that was raised, each by the wall that holds it. */
  readonly terraces: readonly Terrace[];
  readonly next: WallLook;
  /** Whether the house stands among them. */
  readonly house: boolean;
}

const TOPS = ['flat', 'irregular', 'crenellated', 'ruined'];

function nextId(kind: 'wall' | 'path' | 'terrace', used: readonly { readonly id: string }[]): string {
  const ids = new Set(used.map(({ id }) => id));
  let number = 1;
  while (ids.has(`${kind}-${number}`)) number += 1;
  return `${kind}-${number}`;
}

export const nextWallId = (walls: readonly Wall[]): string => nextId('wall', walls);
export const nextTerraceId = (terraces: readonly Terrace[]): string => nextId('terrace', terraces);
export const nextPathId = (paths: readonly WallPath[]): string => nextId('path', paths);

const crossed = new WeakMap<readonly Wall[], WeakMap<readonly WallPath[], readonly PathCrossing[]>>();

/** Where the paths of a project meet its walls. The same lists give the same answer, so everyone may ask. */
export function crossingsOf({ list, paths }: Pick<WallsLook, 'list' | 'paths'>): readonly PathCrossing[] {
  let known = crossed.get(list);
  if (!known) crossed.set(list, known = new WeakMap());
  let found = known.get(paths);
  if (!found) known.set(paths, found = pathCrossings(list, paths));
  return found;
}

/** The walls as they are built, with the gates of the paths. */
export const builtWalls = (look: Pick<WallsLook, 'list' | 'paths'>): readonly Wall[] => wallsWithGates(look.list, crossingsOf(look));

/** A wall and where its foot lies, over the plain. The ground lies higher where it was let in. */
export interface PlacedWall {
  readonly wall: Wall;
  readonly foot: number;
  readonly ground: number;
}

/** Everything of a project that is built of wall: also what holds raised ground, and the steps up to it. */
export function wallsOnStage(look: WallsLook): readonly PlacedWall[] {
  const { terraces, paths } = look;
  return [
    ...terraces.map((wall) => ({ wall, foot: 0, ground: 0 })), ...terraceSteps(terraces, paths),
    ...builtWalls(look).map((wall) => { const foot = footOnTerraces(terraces, wall); return { wall, foot, ground: foot }; })
  ];
}

const lands = new WeakMap<readonly Terrace[], WeakMap<readonly WallPath[], Land>>();

/** The shape of the ground among the walls. */
export function landOf({ terraces, paths }: Pick<WallsLook, 'terraces' | 'paths'>): Land {
  if (terraces.length === 0) return FLAT_LAND;
  let known = lands.get(terraces);
  if (!known) lands.set(terraces, known = new WeakMap());
  let land = known.get(paths);
  if (!land) known.set(paths, land = { at: terraceLand(terraces, paths), grid: null });
  return land;
}

/** How raised ground is held where a design comes from. */
export const terraceLook = (preset: string): Partial<WallLook> => {
  const { terraces } = LAB.walls;
  return Object.entries(terraces).find(([people]) => preset.startsWith(people))?.[1] ?? terraces.house!;
};

export function wallsOfExample({ walls, house, paths = [], terraces = [] }: WallExample): WallsLook {
  const list: Wall[] = [];
  for (const { points, shape, look, openings } of walls) {
    const drawn = drawWall(points.map(([x, z]) => ({ x, z })), {
      id: nextWallId(list),
      seed: list.length + 1,
      look: { ...LAB.walls.look, ...look },
      ...(shape ? { shape } : {})
    });
    if (!drawn) throw new Error('An example wall is too short.');
    list.push(openings.reduce((wall, { at: [x, z], y, ...opening }) => openWall(wall, { x, z, ...(y === undefined ? {} : { y }) }, opening), drawn));
  }
  const trodden: WallPath[] = [];
  for (const { points, width } of paths) {
    const drawn = drawPath(points.map(([x, z]) => ({ x, z })), { id: nextPathId(trodden), width });
    if (!drawn) throw new Error('An example path is too short.');
    trodden.push(drawn);
  }
  const raised: Terrace[] = [];
  for (const { points, shape = 'freehand', height, look } of terraces) {
    const drawn = drawTerrace(points.map(([x, z]) => ({ x, z })), { id: nextTerraceId(raised), seed: raised.length + 1, shape, height, look: { ...terraceLook('house'), ...look } });
    if (!drawn) throw new Error('An example terrace is too small.');
    raised.push(drawn);
  }
  return { list, paths: trodden, terraces: raised, house, next: LAB.walls.look };
}

let first: WallsLook | null = null;

export function exampleWalls(): WallsLook {
  first ??= wallsOfExample(LAB.walls.examples[0] as WallExample);
  return first;
}

function normalizeLook(data: unknown): WallLook {
  const start = LAB.walls.look;
  if (typeof data !== 'object' || data === null) return start;
  const { style, height, thickness, top, growth, material } = data as Partial<Record<keyof WallLook, unknown>>;
  const size = (value: unknown, [low, high]: readonly [number, number], plain: number): number =>
    (typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : plain);
  return {
    style: WALL_STYLES.find(({ id }) => id === style)?.id ?? start.style,
    height: size(height, WALL_LIMITS.height, start.height),
    thickness: size(thickness, WALL_LIMITS.thickness, start.thickness),
    top: (TOPS.find((id) => id === top) as WallLook['top'] | undefined) ?? start.top,
    growth: typeof growth === 'boolean' ? growth : start.growth,
    material: typeof material === 'string' ? material : null
  };
}

/** Walls from a file or a link. Older projects have none. Throws when one of them cannot be built. */
export function normalizeWalls(data: unknown): WallsLook {
  if (typeof data !== 'object' || data === null) return exampleWalls();
  const { list, paths, terraces, next, house } = data as Partial<Record<keyof WallsLook, unknown>>;
  return { list: Array.isArray(list) ? list.map(normalizeWall) : [], paths: Array.isArray(paths) ? paths.map(normalizePath) : [], terraces: Array.isArray(terraces) ? terraces.map(normalizeWall).filter(({ path }) => path.closed) : [], next: normalizeLook(next), house: house !== false };
}
