import type { WallPath } from './wallPath';
import { pathLine } from './wallPath';
import { drawWall } from './drawWall';
import { wallLook, withWallLook, WALL_LIMITS, type Wall, type WallLook } from './Wall';
import { arcTableOf, wallLength, wallLine, type GroundPoint } from './wallCurve';

/** Ground that was raised: a closed wall that holds it, filled to its top. The wall's height is that of the ground over the plain. */
export type Terrace = Wall;

/** One step up a terrace. */
export interface TerraceStep {
  readonly wall: Wall;
  /** Metres its foot lies over the plain; below the ground for the lowest, which a wall is too high for. */
  readonly foot: number;
  /** The ground it stands on. */
  readonly ground: number;
  /** The height somebody stands at on it, and its corners in turn. */
  readonly top: number;
  readonly corners: readonly GroundPoint[];
}

const RISER = 0.18;
const TREAD = 0.34;
/** Steps bite into each other by this much. */
const BITE = 0.03;

const within = (corners: readonly GroundPoint[], x: number, z: number): boolean => {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i, i += 1) {
    const [a, b] = [corners[i]!, corners[j]!];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
};

/** Whether a place lies on a terrace. */
export const onTerrace = (terrace: Terrace, { x, z }: GroundPoint): boolean => within(wallLine(terrace), x, z);

/** The height of raised ground at a place, without its steps. */
export const terraceHeight = (terraces: readonly Terrace[], place: GroundPoint): number => terraces.reduce((most, terrace) => (terrace.dimensions.height > most && onTerrace(terrace, place) ? terrace.dimensions.height : most), 0);

/** A terrace whose edge was drawn on the ground; it need not end where it began. Null while it is too small. */
export function drawTerrace(points: readonly GroundPoint[], { id, shape = 'freehand', seed = 1, look = {}, height }: { readonly id: string; readonly shape?: 'freehand' | 'circle' | 'square'; readonly seed?: number; readonly look?: Partial<WallLook>; readonly height: number }): Terrace | null {
  const closedShape = shape === 'circle' || shape === 'square';
  if (points.length < (closedShape ? 2 : 4)) return null;
  const wall = drawWall(closedShape ? points : [...points, points[0]!], { id, shape, seed, look: { thickness: 0.6, growth: true, ...look, top: 'flat', height } });
  if (!wall?.path.closed) return null;
  const line = wallLine(wall);
  const area = Math.abs(line.reduce((sum, { x, z }, index) => { const next = line[(index + 1) % line.length]!; return sum + x * next.z - next.x * z; }, 0)) / 2;
  return area < 4 ? null : wall;
}

/** The same ground, higher or lower. */
export function raiseTerrace(terrace: Terrace, metres: number): Terrace {
  const [low, high] = WALL_LIMITS.height;
  const height = Math.round(Math.min(high, Math.max(low, terrace.dimensions.height + metres)) * 20) / 20;
  return height === terrace.dimensions.height ? terrace : withWallLook(terrace, { height, top: 'flat' });
}

const known = new WeakMap<readonly Terrace[], WeakMap<readonly WallPath[], readonly TerraceStep[]>>();

/** The steps by which paths climb. The same lists give the same answer. */
export function terraceSteps(terraces: readonly Terrace[], paths: readonly WallPath[]): readonly TerraceStep[] {
  let byPaths = known.get(terraces);
  if (!byPaths) known.set(terraces, byPaths = new WeakMap());
  let steps = byPaths.get(paths);
  if (!steps) byPaths.set(paths, steps = terraces.flatMap((terrace) => paths.flatMap((path) => flights(terrace, path, terraces))));
  return steps;
}

/** Every flight that one path makes up one terrace, where it goes over its edge. */
function flights(terrace: Terrace, path: WallPath, all: readonly Terrace[]): TerraceStep[] {
  const line = pathLine(path);
  const [table, length] = [arcTableOf(line), wallLength(line)];
  /** The path at a distance along it; past its ends it goes straight on. */
  const at = (distance: number): GroundPoint & { readonly alongX: number; readonly alongZ: number } => {
    const inner = Math.min(length, Math.max(0, distance));
    const { x, z, normalX, normalZ } = table.frameAt(inner);
    const [a, b] = [table.frameAt(Math.max(0, inner - 0.05)), table.frameAt(Math.min(length, inner + 0.05))];
    // Which of the two ways along the normal's side the path runs.
    const way = Math.sign((b.x - a.x) * normalZ - (b.z - a.z) * normalX) || 1;
    const [alongX, alongZ] = [normalZ * way, -normalX * way];
    return { x: x + alongX * (distance - inner), z: z + alongZ * (distance - inner), alongX, alongZ };
  };
  const { height, thickness } = terrace.dimensions;
  const { style, material } = wallLook(terrace);
  const made: TerraceStep[] = [];
  const edge = wallLine(terrace);
  let before = within(edge, at(0).x, at(0).z);
  let flight = 0;
  for (let distance = 0.1; distance <= length; distance += 0.1) {
    const { x, z } = at(distance);
    const inside = within(edge, x, z);
    if (inside === before) continue;
    before = inside;
    flight += 1;
    const outward = inside ? -1 : 1;
    const crossing = distance - 0.05;
    // How squarely the path meets the edge: the wall is thicker on a slant.
    const face = thickness / 2 + 0.02;
    const below = at(crossing + outward * (face + 1));
    const base = terraceHeight(all.filter((other) => other !== terrace), below);
    const climb = height - base;
    if (climb < 0.1) continue;
    const count = Math.max(1, Math.round(climb / RISER));
    for (let index = 1; index < count; index += 1) {
      const place = at(crossing + outward * (face + TREAD * (index - 0.5)));
      const top = height - (climb * index) / count;
      const half = path.width / 2 + 0.1;
      const [sideX, sideZ] = [-place.alongZ, place.alongX];
      const ends = [-half, half].map((by) => ({ x: place.x + sideX * by, z: place.z + sideZ * by }));
      const tall = Math.max(WALL_LIMITS.height[0], top - base);
      const wall = drawWall(ends, { id: `${terrace.id}-${path.id}-${flight}-${index}`, shape: 'line', seed: terrace.seed + index, look: { style, material, height: Math.round(tall * 1000) / 1000, thickness: TREAD + BITE, top: 'flat', growth: false } });
      if (!wall) continue;
      // The uppermost goes on to the middle of the wall, over which the edge runs.
      const [near, far] = [-TREAD / 2 - (index === 1 ? face + 0.15 : 0), TREAD / 2];
      const corner = (across: number, out: number): GroundPoint => ({ x: place.x + sideX * half * across + place.alongX * outward * out, z: place.z + sideZ * half * across + place.alongZ * outward * out });
      made.push({ wall, foot: top - tall, ground: base, top, corners: [corner(-1, near), corner(1, near), corner(1, far), corner(-1, far)] });
    }
  }
  return made;
}

/** The height of the ground with its terraces and the steps up to them. */
export function terraceLand(terraces: readonly Terrace[], paths: readonly WallPath[]): (x: number, z: number) => number {
  if (terraces.length === 0) return () => 0;
  const steps = terraceSteps(terraces, paths);
  return (x, z) => steps.reduce((most, { top, corners }) => (top > most && within(corners, x, z) ? top : most), terraceHeight(terraces, { x, z }));
}

/** Metres that a wall's foot lies over the plain: as high as the lowest ground under it. */
export const footOnTerraces = (terraces: readonly Terrace[], wall: Wall): number => (terraces.length === 0 ? 0 : wallLine(wall).reduce((least, place) => Math.min(least, terraceHeight(terraces, place)), Infinity));
