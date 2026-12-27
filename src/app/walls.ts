import { LAB, type WallExample } from '../config/labConfig';
import {
  drawPath, drawWall, normalizePath, normalizeWall, openWall, pathCrossings, wallsWithGates, WALL_LIMITS, WALL_STYLES,
  type PathCrossing, type Wall, type WallLook, type WallPath
} from '../library/walls/index';

/** The walls of a project, and what the next one will look like. */
export interface WallsLook {
  readonly list: readonly Wall[];
  /** They open gates in the walls they cross. The walls of the list are without these. */
  readonly paths: readonly WallPath[];
  readonly next: WallLook;
  /** Whether the house stands among them. */
  readonly house: boolean;
}

const TOPS = ['flat', 'irregular', 'crenellated', 'ruined'];

function nextId(kind: 'wall' | 'path', used: readonly { readonly id: string }[]): string {
  const ids = new Set(used.map(({ id }) => id));
  let number = 1;
  while (ids.has(`${kind}-${number}`)) number += 1;
  return `${kind}-${number}`;
}

export const nextWallId = (walls: readonly Wall[]): string => nextId('wall', walls);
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

export function wallsOfExample({ walls, house, paths = [] }: WallExample): WallsLook {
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
  return { list, paths: trodden, house, next: LAB.walls.look };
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
  const { list, paths, next, house } = data as Partial<Record<keyof WallsLook, unknown>>;
  return { list: Array.isArray(list) ? list.map(normalizeWall) : [], paths: Array.isArray(paths) ? paths.map(normalizePath) : [], next: normalizeLook(next), house: house !== false };
}
