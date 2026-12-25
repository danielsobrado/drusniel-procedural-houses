import { LAB, type WallExample } from '../config/labConfig';
import { drawWall, normalizeWall, openWall, WALL_LIMITS, WALL_STYLES, type Wall, type WallLook } from '../library/walls/index';

/** The walls of a project, and what the next one will look like. */
export interface WallsLook {
  readonly list: readonly Wall[];
  readonly next: WallLook;
  /** Whether the house stands among them. */
  readonly house: boolean;
}

const TOPS = ['flat', 'irregular', 'crenellated', 'ruined'];

export function nextWallId(walls: readonly Wall[]): string {
  const used = new Set(walls.map(({ id }) => id));
  let number = 1;
  while (used.has(`wall-${number}`)) number += 1;
  return `wall-${number}`;
}

export function wallsOfExample({ walls, house }: WallExample): WallsLook {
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
  return { list, house, next: LAB.walls.look };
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
  const { list, next, house } = data as Partial<Record<keyof WallsLook, unknown>>;
  return { list: Array.isArray(list) ? list.map(normalizeWall) : [], next: normalizeLook(next), house: house !== false };
}
