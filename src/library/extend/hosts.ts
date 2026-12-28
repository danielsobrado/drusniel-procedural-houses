import { createShapeRoofHeightField } from '../../kernel/workshop/shapes/ShapeRoofHeight.js';
import { shapeEnvelopeAtHeight } from '../../kernel/workshop/shapes/ShapeEnvelope.js';
import { createShapeRoofSurface } from '../../kernel/workshop/shapes/ShapeRoofSurface.js';
import { createShapeWallSurface } from '../../kernel/workshop/shapes/ShapeWallSurface.js';
import { planRegisteredShape } from '../../kernel/workshop/shapes/ShapeRegistry.js';
import { manorOpenings } from '../../kernel/workshop/ProceduralMedievalGenerator.js';
import { bodyFrame, takesExtensions } from '../../kernel/workshop/village/BuiltBodies.js';
import { drawnBack } from '../../kernel/workshop/village/HouseExtensions.js';
import { houseFrame } from '../../kernel/workshop/village/HouseGenerator.js';
import { withGeometryOnly } from '../../kernel/workshop/WorkshopGeometryMode.js';
import type { HouseRecipe } from '../HouseRecipe';
import { RULES, type HouseSide } from './edits';
import { placeOf, shareAt, type Place, type Plan } from './perimeter';

/** A box in the frame of a host: `x` along its front, `z` out of it, from its middle. */
export interface Block {
  readonly what: string;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly y0: number;
  readonly y1: number;
  /** Somebody walks here: a roof on posts may stand over it. */
  readonly way?: true;
}

/** A window or a door in one of its walls. */
export interface WallOpening {
  readonly id: string;
  readonly side: HouseSide;
  readonly along: number;
  readonly width: number;
  readonly y0: number;
  readonly y1: number;
  readonly door: boolean;
}

/** A part of a house that something can be built against. */
export interface Host {
  readonly id: string;
  readonly label: string;
  /** Its middle in the frame of the finished house, and how far it is turned, degrees. */
  readonly at: readonly [number, number];
  readonly turn: number;
  /** From outer face to outer face. */
  readonly width: number;
  readonly depth: number;
  /** Its lowest floor over the ground. Every other height of a host is over that floor. */
  readonly floor: number;
  /** The top of each storey. */
  readonly tops: readonly number[];
  readonly ridge: number;
  /** The roof over a point of its frame, or null beside it. */
  roofAt(x: number, z: number): number | null;
  /** Sides that have a wall of their own. */
  readonly sides: readonly HouseSide[];
  readonly blocks: readonly Block[];
  readonly openings: readonly WallOpening[];
  /** The narrowest that can be built against it. */
  readonly least: number;
  /** How far to both sides of its middle a wall can be built against. */
  reach(side: HouseSide): number;
  /** How far behind its face the wall stands at worst, up to `top`: a round or a leaning wall draws back. */
  setBack(side: HouseSide, from: number, to: number, top: number): number;
  /** The lowest that a broken wall stands there. Null for walls that are whole. */
  readonly broken: ((side: HouseSide, from: number, to: number) => number) | null;
  /** Its own walls can be pulled. */
  readonly pulls: boolean;
  /** Its windows can be moved, and paths open its walls. */
  readonly opens: boolean;
  /** Roofs that meet are cut to each other, so one need not pass clear under the other. */
  readonly merges: boolean;
}

/** One volume of a free-form house, as the generator keeps it. */
export interface Volume {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly position: readonly [number, number];
  readonly rotation: number;
  readonly elevation: number;
  readonly height: number;
  readonly levels: number;
  readonly thickness: number;
  readonly taper: number;
  readonly footprint: Plan & { readonly family: string };
  readonly roof: { readonly family: string; readonly axis: 'width' | 'depth'; readonly rise: number; readonly overhang: number; readonly sweep: number };
  readonly openings: readonly { readonly id: string; readonly role: string; readonly at: number; readonly bottom: number; readonly width: number; readonly height: number }[];
  readonly features: readonly { readonly id: string; readonly kind: string; readonly at: number; readonly width: number; readonly depth: number; readonly bottom: number; readonly height: number }[];
  readonly stages?: readonly unknown[];
  readonly ruin?: { readonly amount: number };
  readonly interior?: string;
  readonly chimney: boolean;
  readonly surface: string;
  readonly posts?: { readonly feet: readonly (readonly number[])[]; readonly beams: readonly (readonly number[])[] };
}

const SIDES: readonly HouseSide[] = ['front', 'back', 'left', 'right'];
export const isAcross = (side: HouseSide): boolean => side === 'front' || side === 'back';
export const wallLength = (host: Pick<Host, 'width' | 'depth'>, side: HouseSide): number => (isAcross(side) ? host.width : host.depth);

/** A stretch of ground before a wall, or behind it with a negative `out`. */
export function before(host: Pick<Host, 'width' | 'depth'>, side: HouseSide, from: number, to: number, out: number): Omit<Block, 'what' | 'y0' | 'y1'> {
  const way = side === 'front' || side === 'right' ? 1 : -1;
  const face = (way * (isAcross(side) ? host.depth : host.width)) / 2;
  const [near, far] = [Math.min(face, face + way * out), Math.max(face, face + way * out)];
  return isAcross(side) ? { x0: from, x1: to, z0: near, z1: far } : { x0: near, x1: far, z0: from, z1: to };
}

/** A point of the house in the frame of a host. */
export function intoHost({ at, turn }: Pick<Host, 'at' | 'turn'>, x: number, z: number): [number, number] {
  const [cos, sin, dx, dz] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180), x - at[0], z - at[1]];
  return [dx * cos + dz * sin, -dx * sin + dz * cos];
}

export function outOfHost({ at, turn }: Pick<Host, 'at' | 'turn'>, x: number, z: number): [number, number] {
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return [at[0] + x * cos - z * sin, at[1] + x * sin + z * cos];
}

const doorstep = (host: Pick<Host, 'width' | 'depth'>, { side, along, width, y0, y1 }: WallOpening): Block => ({
  ...(y0 > 0.6 ? { what: 'A door upstairs' } : { what: 'The door', way: true as const }), y0, y1, ...before(host, side, along - width / 2 - RULES.door, along + width / 2 + RULES.door, RULES.ahead)
});

export const volumesOf = (recipe: HouseRecipe): readonly Volume[] => recipe.composition.primitives as readonly Volume[];

/** Lower than this over the ground there is no room for posts. */
const RAISED = 0.9;
/** The least wall that a lean-to fits under. */
const LOWEST = 2.35;
/** How far a curved wall may draw back beside the middle of an extension. */
const DRAWN = 0.9;

/** Why nothing can be built against a volume, or null when it can. */
export function unfitVolume(volume: Volume): string | null {
  if (volume.kind !== 'curved-volume') return 'It is not a building.';
  if (volume.posts) return `${volume.label} stands on posts.`;
  if (volume.interior === 'none') return `${volume.label} has no room inside to add to.`;
  if (volume.elevation > 0.05 && volume.elevation < RAISED) return `${volume.label} stands on a low platform.`;
  if (volume.height < LOWEST) return `${volume.label} is too low to build against.`;
  return null;
}

/** Whether its walls can be pulled: straight ones, upright, whole and on the ground, under a pitched roof. */
const pullable = ({ footprint, elevation, taper, stages, ruin, features, roof }: Volume): boolean => footprint.family === 'rounded' && elevation <= 0.05 && Math.abs(taper - 1) <= 0.06
  && !stages?.length && !ruin?.amount && !features.some(({ kind }) => kind === 'jetty') && ['gable', 'hip'].includes(roof.family);

/** Straight wall outside, from the outline between the middles of the walls. */
export const outer = ({ footprint, thickness }: Volume): { width: number; depth: number } => ({ width: footprint.width + thickness, depth: footprint.depth + thickness });

export const BUTTRESS = 'A buttress';
const FEATURES: Readonly<Record<string, string>> = { dormer: 'A dormer', bay: 'The bay window', porch: 'The porch', buttress: BUTTRESS, balcony: 'The balcony', turret: 'The turret', chimney: 'The chimney', crest: 'The crest' };

/** A volume is no narrower than two metres between the middles of its walls. */
const NARROWEST = 2.3;

interface HeightField { heightAt(x: number, z: number): number }
interface WallSurface { point(distance: number, y: number, offset: number): readonly [number, number, number]; ruinHeight(distance: number): number; readonly length: number }
type Point = readonly [number, number];

/** Places at which the outline of a round plan is tried. */
const OUTLINE = 720;

/** Metres between two places where the plan of a wall is looked at. */
const LOOK = 0.12;

/** A closed line as points close to one another. */
function dense(corners: readonly Point[]): Point[] {
  return corners.flatMap(([x, z], index) => {
    const [u, v] = corners[(index + 1) % corners.length]!;
    const count = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / LOOK));
    return Array.from({ length: count }, (_, step): Point => [x + ((u - x) * step) / count, z + ((v - z) * step) / count]);
  });
}

/** What the walls of a volume are like from outside, whatever its plan: in its own frame. */
function wallsOf(volume: Volume): Pick<Host, 'width' | 'depth' | 'reach' | 'setBack' | 'broken'> & { place(at: number): { side: HouseSide | null; along: number } } {
  const plan = planRegisteredShape(volume as never) as unknown as { boundary: readonly Point[] };
  const frame = { at: volume.position, turn: volume.rotation };
  const half = volume.thickness / 2;
  const rings = new Map<number, Point[]>();
  /** The outer face at a height over the floor. */
  const ring = (y: number): Point[] => {
    let line = rings.get(y);
    if (!line) {
      const middle = (shapeEnvelopeAtHeight(plan as never, volume.elevation + y) as unknown as Point[]).map(([x, z]) => intoHost(frame, x, z));
      line = dense(middle).map(([x, z]) => { const long = Math.hypot(x, z) || 1; return [x * (1 + half / long), z * (1 + half / long)]; });
      rings.set(y, line);
    }
    return line;
  };
  const straightWalls = volume.footprint.family === 'rounded';
  const size = straightWalls ? outer(volume) : ring(0).reduce((most, [x, z]) => ({ width: Math.max(most.width, 2 * Math.abs(x)), depth: Math.max(most.depth, 2 * Math.abs(z)) }), { width: 0, depth: 0 });
  /** A point as its place along a side and how far out from the middle, or null when it is on the far half. */
  const seen = (side: HouseSide, [x, z]: Point): { along: number; out: number } => {
    const way = side === 'front' || side === 'right' ? 1 : -1;
    return isAcross(side) ? { along: x, out: way * z } : { along: z, out: way * x };
  };
  const behind = (side: HouseSide, from: number, to: number, y: number): number => {
    const face = (isAcross(side) ? size.depth : size.width) / 2;
    let back = 0;
    // The part of the wall that faces this way is the outermost at each place along it.
    const outermost = new Map<number, number>();
    for (const point of ring(y)) {
      const { along, out } = seen(side, point);
      if (out <= 0 || along < from - LOOK || along > to + LOOK) continue;
      const slot = Math.round(along / (2 * LOOK));
      outermost.set(slot, Math.max(outermost.get(slot) ?? 0, out));
    }
    for (const out of outermost.values()) back = Math.max(back, face - out);
    return outermost.size === 0 ? face : back;
  };
  const leans = volume.taper !== 1 || (volume.stages?.length ?? 0) > 0;
  const setBack = (side: HouseSide, from: number, to: number, top: number): number => (straightWalls && !leans ? 0 : Math.max(behind(side, from, to, 0), behind(side, from, to, Math.min(volume.height, Math.round(top * 10) / 10))));
  const reaches = new Map<HouseSide, number>();
  const surface = createShapeWallSurface(plan as never) as unknown as WallSurface;
  const place = (at: number): { side: HouseSide | null; along: number } => {
    if (straightWalls) return placeOf(volume.footprint, at);
    const [wx, , wz] = surface.point(at * surface.length, 0, half);
    const [x, z] = intoHost(frame, wx, wz);
    return Math.abs(x) / size.width > Math.abs(z) / size.depth ? { side: x > 0 ? 'right' : 'left', along: z } : { side: z > 0 ? 'front' : 'back', along: x };
  };
  return {
    ...size, setBack, place,
    reach: (side) => {
      const whole = (isAcross(side) ? size.width : size.depth) / 2 - RULES.corner;
      if (straightWalls) return whole;
      let reach = reaches.get(side);
      if (reach === undefined) {
        reach = 0;
        while (reach + RULES.snap <= whole && behind(side, -reach - RULES.snap, reach + RULES.snap, 0) <= DRAWN) reach += RULES.snap;
        reaches.set(side, reach);
      }
      return reach;
    },
    broken: volume.ruin?.amount ? (side, from, to) => {
      let low = volume.height;
      const count = Math.ceil(surface.length / LOOK);
      for (let index = 0; index < count; index += 1) {
        const { side: wall, along } = place(index / count);
        if (wall === side && along > from - LOOK && along < to + LOOK) low = Math.min(low, surface.ruinHeight(index * surface.length / count));
      }
      return low;
    } : null
  };
}

/** Higher than this one storey is a hall or a shaft. What is built on has storeys of the usual height. */
const TALL = 5.5;
const USUAL = 3.2;

function storeysOf({ height, levels }: Volume): number[] {
  const count = height / levels > TALL ? Math.round(height / USUAL) : levels;
  return Array.from({ length: count }, (_, index) => (height * (index + 1)) / count);
}

/** Whether this is the deck a raised house stands on: at its floor, and all the way under it. What is built on stands there too. */
function deckOf({ elevation }: Volume, other: Volume, line: readonly Point[]): boolean {
  const { mode, width = 0 } = other as unknown as { mode?: string; width?: number };
  return other.kind === 'traversal' && mode === 'walkway' && elevation > 0.05 && Math.abs(other.elevation - elevation) < 0.3
    && line.some(([x, z], index) => {
      const [u, v] = line[index + 1] ?? [x, z];
      const share = Math.min(1, Math.max(0, -(x * (u - x) + z * (v - z)) / ((u - x) ** 2 + (v - z) ** 2 || 1)));
      return Math.hypot(x + (u - x) * share, z + (v - z) * share) < width / 4;
    });
}

/** The share of a volume's outline at a place on one of its walls, whatever its plan. */
export function shareOf(volume: Volume, side: HouseSide, along: number): number {
  if (volume.footprint.family === 'rounded') return shareAt(volume.footprint, side, along);
  const { place } = wallsOf(volume);
  let [best, off] = [0, Infinity];
  for (let step = 0; step < OUTLINE; step += 1) {
    const found = place(step / OUTLINE);
    if (found.side === side && Math.abs(found.along - along) < off) [best, off] = [step / OUTLINE, Math.abs(found.along - along)];
  }
  return best;
}

/** The wall that a share of a volume's outline falls on, and where. */
export const sideOf = (volume: Volume, share: number): Place => wallsOf(volume).place(share);

function volumeHost(volume: Volume, all: readonly Volume[]): Host {
  const { place: placeAt, ...walls } = wallsOf(volume);
  const size = walls;
  const frame = { at: volume.position, turn: volume.rotation };
  const field = (createShapeRoofHeightField(volume as never) ?? createShapeRoofSurface(planRegisteredShape(volume as never) as never)) as unknown as HeightField;
  const openings = volume.openings.flatMap(({ id, role, at, bottom, width, height }): WallOpening[] => {
    const { side, along } = placeAt(at);
    return side ? [{ id, side, along, width, y0: bottom, y1: bottom + height, door: role === 'door' || role === 'arch' }] : [];
  });
  const blocks: Block[] = openings.filter(({ door }) => door).map((opening) => doorstep(size, opening));
  for (const { kind, at, width, depth, bottom, height } of volume.features) {
    // An upper floor that juts out goes all round the house, and the roof of an extension runs into it.
    if (kind === 'jetty') continue;
    const { side, along } = placeAt(at);
    const [y0, y1] = kind === 'dormer' ? [volume.height, volume.height + height] : [kind === 'bay' || kind === 'balcony' || kind === 'crest' ? bottom : 0, bottom + height];
    if (side) blocks.push({ what: FEATURES[kind] ?? 'Something', y0, y1, ...before(size, side, along - width / 2 - 0.2, along + width / 2 + 0.2, kind === 'dormer' ? -depth - 0.6 : depth) });
  }
  if (volume.chimney && openings.some(({ door }) => door)) {
    const [x, z] = [-volume.footprint.width * 0.23, volume.footprint.depth * 0.12];
    blocks.push({ what: 'The chimney', x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5, y0: volume.height, y1: volume.height + volume.roof.rise + 1 });
  }
  for (const other of all) {
    if (other === volume) continue;
    const { boundary } = planRegisteredShape(other as never) as unknown as { boundary: readonly [number, number][] };
    const reach = (other.thickness ?? (other as unknown as { width?: number }).width ?? 0) / 2;
    const y0 = other.elevation - volume.elevation;
    // Long walls and paths are taken piece by piece: their one box would cover a whole yard.
    const solid = other.kind === 'curved-volume';
    const points = boundary.map(([x, z]) => intoHost(frame, x, z));
    if (deckOf(volume, other, points)) continue;
    const pieces = solid ? [points] : points.slice(1).map((point, index) => [points[index]!, point]);
    for (const piece of pieces) {
      const [xs, zs] = [piece.map(([x]) => x), piece.map(([, z]) => z)];
      const path = other.kind === 'traversal' && !(other as unknown as { rise?: number }).rise && Math.abs(y0) < 0.3;
      blocks.push({ ...(path ? { way: true as const } : {}), what: other.kind === 'traversal' ? 'The path' : other.label, x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, z0: Math.min(...zs) - reach, z1: Math.max(...zs) + reach, y0, y1: y0 + (other.height ?? 0.2) + (solid && other.roof.family !== 'flat' ? other.roof.rise : 0) });
    }
  }
  return {
    id: volume.id, label: volume.label, ...frame, ...walls, blocks, openings, merges: true, least: NARROWEST, floor: volume.elevation > 0.05 ? volume.elevation : 0, pulls: pullable(volume), opens: walls.broken === null,
    sides: SIDES,
    tops: storeysOf(volume),
    ridge: volume.roof.family === 'flat' ? volume.height : volume.height + volume.roof.rise,
    roofAt: (x, z) => {
      const reach = volume.roof.overhang;
      return Math.abs(x) > size.width / 2 + reach || Math.abs(z) > size.depth / 2 + reach ? null : field.heightAt(...outOfHost(frame, x, z)) - volume.elevation;
    }
  };
}

interface Storey {
  readonly id: string;
  readonly label: string;
  readonly ground?: boolean;
  readonly skip?: readonly HouseSide[];
  readonly box: Omit<Block, 'what'>;
  /** The radius of a round wall, and how thick it is. */
  readonly round?: number;
  readonly thick?: number;
}
interface Facade { readonly origin: readonly [number, number]; readonly direction: readonly [number, number]; readonly length: number; readonly y0: number }
interface Frame {
  readonly storeys: readonly Storey[];
  readonly stack: readonly Storey[];
  readonly openings: readonly { readonly key: string; readonly hostId: string; readonly centerX: number; readonly bottom: number; readonly width: number; readonly springHeight: number; readonly radius: number; readonly door: boolean }[];
  readonly facades: ReadonlyMap<string, Readonly<Record<HouseSide, Facade>>>;
  readonly roofs: readonly { heightAt(x: number, z: number): number | null }[];
  readonly solids: readonly (Omit<Block, 'what'> & { readonly name: string })[];
  readonly centre: { readonly x: number; readonly z: number };
}

const NAMES: Readonly<Record<string, string>> = { chimney: 'The chimney', stair: 'The stair', dormer: 'A dormer', tower: 'The tower' };

/** How far beside its middle a round wall is still met within its own thickness. */
const roundReach = (radius: number, thick: number): number => Math.floor(Math.sqrt(radius ** 2 - (radius - Math.min(DRAWN, thick)) ** 2) / RULES.snap) * RULES.snap;

/** `whole`: it is built in one piece, and its windows stay where they are. */
function storeyHost({ storeys, stack, openings, facades, roofs, solids, centre }: Frame, whole = false): Host | null {
  const [ground] = stack;
  if (!ground) return null;
  const { x0, x1, z0, z1, y0: floor } = ground.box;
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const size = { width: x1 - x0, depth: z1 - z0 };
  const near = (box: Omit<Block, 'what'>): Omit<Block, 'what'> => ({ x0: box.x0 - mx, x1: box.x1 - mx, z0: box.z0 - mz, z1: box.z1 - mz, y0: box.y0 - floor, y1: box.y1 - floor });
  const holes = openings.flatMap((opening): WallOpening[] => {
    const storey = stack.find(({ id }) => opening.hostId === id || opening.hostId.startsWith(`${id}-`) && SIDES.some((side) => opening.hostId === `${id}-${side}`));
    if (!storey) return [];
    const side = SIDES.find((name) => opening.hostId === `${storey.id}-${name}`) ?? (['front', 'back', 'right', 'left'] as const).find((name) => !storey.skip?.includes(name))!;
    const { origin, direction, length, y0 } = facades.get(storey.id)![side];
    const run = length / 2 + opening.centerX;
    const along = isAcross(side) ? origin[0] + direction[0] * run - mx : origin[1] + direction[1] * run - mz;
    return [{ id: opening.key, side, along, width: opening.width, y0: y0 - floor + opening.bottom, y1: y0 - floor + opening.bottom + opening.springHeight + opening.radius, door: opening.door }];
  });
  const top = stack.at(-1)!.box.y1 - floor;
  const heightOf = (roof: Frame['roofs'][number], x: number, z: number): number | null => { const y = roof.heightAt(x, z); return y === null ? null : y - floor; };
  return {
    id: ground.id, label: 'House', at: [mx - centre.x, mz - centre.z], turn: 0, ...size, merges: false, least: 0, floor: Math.max(0, floor), pulls: false, opens: !whole, broken: null,
    reach: (side) => (ground.round ? roundReach(ground.round, ground.thick!) : wallLength(size, side) / 2 - RULES.corner),
    setBack: (_side, from, to) => drawnBack(ground as never, { at: (from + to) / 2, width: to - from } as never),
    tops: stack.map(({ box }) => box.y1 - floor),
    ridge: Math.max(top, ...roofs.map((roof) => heightOf(roof, mx, mz) ?? 0)),
    roofAt: (x, z) => roofs.reduce<number | null>((best, roof) => { const y = heightOf(roof, x + mx, z + mz); return y === null ? best : Math.max(y, best ?? y); }, null),
    sides: SIDES.filter((side) => !ground.skip?.includes(side)),
    openings: holes,
    blocks: [
      ...holes.filter(({ door }) => door).map((opening) => doorstep(size, opening)),
      ...holes.filter(({ door }) => whole && !door).map((opening) => ({ what: 'A window', y0: opening.y0, y1: opening.y1, ...before(size, opening.side, opening.along - opening.width / 2 - 0.15, opening.along + opening.width / 2 + 0.15, 0.5) })),
      ...solids.map(({ name, ...box }) => ({ what: NAMES[name] ?? 'Something', ...near(box) })),
      ...storeys.filter((storey) => !stack.includes(storey)).map(({ label, box }) => ({ what: label, ...near(box) }))
    ]
  };
}

/** The openings of a manor's front; none for a tower, which has its own. */
export const manorFront = (recipe: HouseRecipe): never => (recipe.archetype === 'manor' ? manorOpenings(recipe) : undefined) as never;

const frames = new Map<string, Host | null>();
const KEPT = 12;

/** The house that a village design stands its extensions against. Worked out once for each shape. */
function villageHost(recipe: HouseRecipe): Host | null {
  const { materialLibrary: _l, materialDefaults: _d, materialAreaOverrides: _o, componentTransforms: _t, edits, ...shape } = recipe;
  const key = JSON.stringify([shape, edits?.stretches, edits?.openings, edits?.cuts]);
  let host = frames.get(key);
  if (host === undefined) {
    host = storeyHost(withGeometryOnly(() => (recipe.archetype === 'house' ? houseFrame(recipe) : bodyFrame(recipe, manorFront(recipe)))) as unknown as Frame, recipe.archetype !== 'house');
    frames.set(key, host);
    if (frames.size > KEPT) frames.delete(frames.keys().next().value as string);
  }
  return host;
}

/** Every part of a house, without its extensions, that something can be built against. Empty when there is none, with the reason. */
export function hostsOf(recipe: HouseRecipe): { readonly hosts: readonly Host[]; readonly reason: string | null } {
  const volumes = volumesOf(recipe);
  if (volumes.length > 0) {
    const buildings = volumes.filter(({ kind }) => kind === 'curved-volume');
    const hosts = buildings.filter((volume) => !unfitVolume(volume)).map((volume) => volumeHost(volume, volumes));
    return { hosts, reason: hosts.length > 0 ? null : buildings[0] ? unfitVolume(buildings[0]) : 'This design has no building with walls to change.' };
  }
  if (!takesExtensions(recipe.archetype)) return { hosts: [], reason: 'It has no room inside to add to.' };
  const host = villageHost(recipe);
  return { hosts: host ? [host] : [], reason: host ? null : 'This house has no walls to build against.' };
}
