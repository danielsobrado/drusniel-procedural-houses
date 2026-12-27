import { createShapeRoofHeightField } from '../../kernel/workshop/shapes/ShapeRoofHeight.js';
import { planRegisteredShape } from '../../kernel/workshop/shapes/ShapeRegistry.js';
import { houseFrame } from '../../kernel/workshop/village/HouseGenerator.js';
import { withGeometryOnly } from '../../kernel/workshop/WorkshopGeometryMode.js';
import type { HouseRecipe } from '../HouseRecipe';
import { RULES, type HouseSide } from './edits';
import { placeOf, type Plan } from './perimeter';

/** A box in the frame of a host: `x` along its front, `z` out of it, from its middle. */
export interface Block {
  readonly what: string;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly y0: number;
  readonly y1: number;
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
  readonly ruin?: unknown;
  readonly chimney: boolean;
  readonly surface: string;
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
  what: y0 > 0.6 ? 'A door upstairs' : 'The door', y0, y1, ...before(host, side, along - width / 2 - RULES.door, along + width / 2 + RULES.door, RULES.ahead)
});

export const volumesOf = (recipe: HouseRecipe): readonly Volume[] => recipe.composition.primitives as readonly Volume[];

/** Why nothing can be built against a volume, or null when it can. */
export function unfitVolume(volume: Volume): string | null {
  if (volume.kind !== 'curved-volume') return 'It is not a building.';
  if (volume.footprint.family !== 'rounded') return `${volume.label} has curved walls.`;
  if (volume.elevation > 0.05) return `${volume.label} does not stand on the ground.`;
  if (Math.abs(volume.taper - 1) > 0.06 || (volume.stages?.length ?? 0) > 0) return `${volume.label} has leaning or stepped walls.`;
  if (volume.ruin) return `${volume.label} is a ruin.`;
  if (volume.features.some(({ kind }) => kind === 'jetty')) return `The upper floor of ${volume.label.toLowerCase()} juts out over its walls.`;
  if (!['gable', 'hip'].includes(volume.roof.family)) return `${volume.label} has no pitched roof to join.`;
  return null;
}

/** Straight wall outside, from the outline between the middles of the walls. */
export const outer = ({ footprint, thickness }: Volume): { width: number; depth: number } => ({ width: footprint.width + thickness, depth: footprint.depth + thickness });

const FEATURES: Readonly<Record<string, string>> = { dormer: 'A dormer', bay: 'The bay window', porch: 'The porch', buttress: 'A buttress', balcony: 'The balcony', turret: 'The turret', chimney: 'The chimney', crest: 'The crest' };

/** A volume is no narrower than two metres between the middles of its walls. */
const NARROWEST = 2.3;

function volumeHost(volume: Volume, all: readonly Volume[]): Host {
  const size = outer(volume);
  const frame = { at: volume.position, turn: volume.rotation };
  const field = createShapeRoofHeightField(volume as never) as unknown as { heightAt(x: number, z: number): number };
  const openings = volume.openings.flatMap(({ id, role, at, bottom, width, height }): WallOpening[] => {
    const { side, along } = placeOf(volume.footprint, at);
    return side ? [{ id, side, along, width, y0: bottom, y1: bottom + height, door: role === 'door' || role === 'arch' }] : [];
  });
  const blocks: Block[] = openings.filter(({ door }) => door).map((opening) => doorstep(size, opening));
  for (const { kind, at, width, depth, bottom, height } of volume.features) {
    const { side, along } = placeOf(volume.footprint, at);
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
    const y0 = other.elevation;
    // Long walls and paths are taken piece by piece: their one box would cover a whole yard.
    const solid = other.kind === 'curved-volume';
    const points = boundary.map(([x, z]) => intoHost(frame, x, z));
    const pieces = solid ? [points] : points.slice(1).map((point, index) => [points[index]!, point]);
    for (const piece of pieces) {
      const [xs, zs] = [piece.map(([x]) => x), piece.map(([, z]) => z)];
      blocks.push({ what: other.kind === 'traversal' ? 'The path' : other.label, x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, z0: Math.min(...zs) - reach, z1: Math.max(...zs) + reach, y0, y1: y0 + (other.height ?? 0.2) + (solid ? other.roof.rise : 0) });
    }
  }
  return {
    id: volume.id, label: volume.label, ...frame, ...size, blocks, openings, merges: true, least: NARROWEST, sides: SIDES,
    tops: Array.from({ length: volume.levels }, (_, index) => (volume.height * (index + 1)) / volume.levels),
    ridge: volume.height + volume.roof.rise,
    roofAt: (x, z) => {
      const reach = volume.roof.overhang;
      return Math.abs(x) > size.width / 2 + reach || Math.abs(z) > size.depth / 2 + reach ? null : field.heightAt(...outOfHost(frame, x, z));
    }
  };
}

interface Storey {
  readonly id: string;
  readonly label: string;
  readonly ground?: boolean;
  readonly skip?: readonly HouseSide[];
  readonly box: Omit<Block, 'what'>;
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

const NAMES: Readonly<Record<string, string>> = { chimney: 'The chimney', stair: 'The stair', dormer: 'A dormer' };

function storeyHost({ storeys, stack, openings, facades, roofs, solids, centre }: Frame): Host | null {
  const [ground] = stack;
  if (!ground?.ground) return null;
  const { x0, x1, z0, z1 } = ground.box;
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const size = { width: x1 - x0, depth: z1 - z0 };
  const near = (box: Omit<Block, 'what'>): Omit<Block, 'what'> => ({ x0: box.x0 - mx, x1: box.x1 - mx, z0: box.z0 - mz, z1: box.z1 - mz, y0: box.y0, y1: box.y1 });
  const holes = openings.flatMap((opening): WallOpening[] => {
    const storey = stack.find(({ id }) => opening.hostId === id || opening.hostId.startsWith(`${id}-`) && SIDES.some((side) => opening.hostId === `${id}-${side}`));
    if (!storey) return [];
    const side = SIDES.find((name) => opening.hostId === `${storey.id}-${name}`) ?? (['front', 'back', 'right', 'left'] as const).find((name) => !storey.skip?.includes(name))!;
    const { origin, direction, length, y0 } = facades.get(storey.id)![side];
    const run = length / 2 + opening.centerX;
    const along = isAcross(side) ? origin[0] + direction[0] * run - mx : origin[1] + direction[1] * run - mz;
    return [{ id: opening.key, side, along, width: opening.width, y0: y0 + opening.bottom, y1: y0 + opening.bottom + opening.springHeight + opening.radius, door: opening.door }];
  });
  const top = stack.at(-1)!.box.y1;
  return {
    id: ground.id, label: 'House', at: [mx - centre.x, mz - centre.z], turn: 0, ...size, merges: false, least: 0,
    tops: stack.map(({ box }) => box.y1),
    ridge: Math.max(top, ...roofs.map((roof) => roof.heightAt(mx, mz) ?? 0)),
    roofAt: (x, z) => roofs.reduce<number | null>((best, roof) => { const y = roof.heightAt(x + mx, z + mz); return y === null ? best : Math.max(y, best ?? y); }, null),
    sides: SIDES.filter((side) => !ground.skip?.includes(side)),
    openings: holes,
    blocks: [
      ...holes.filter(({ door }) => door).map((opening) => doorstep(size, opening)),
      ...solids.map(({ name, ...box }) => ({ what: NAMES[name] ?? 'Something', ...near(box) })),
      ...storeys.filter((storey) => !stack.includes(storey)).map(({ label, box }) => ({ what: label, ...near(box) }))
    ]
  };
}

const frames = new Map<string, Host | null>();
const KEPT = 12;

/** The house that a village design stands its extensions against. Worked out once for each shape. */
function villageHost(recipe: HouseRecipe): Host | null {
  const { materialLibrary: _l, materialDefaults: _d, materialAreaOverrides: _o, componentTransforms: _t, edits, ...shape } = recipe;
  const key = JSON.stringify([shape, edits?.stretches]);
  let host = frames.get(key);
  if (host === undefined) {
    host = storeyHost(withGeometryOnly(() => houseFrame(recipe)) as unknown as Frame);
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
  if (recipe.archetype !== 'house') return { hosts: [], reason: 'Only houses take a wing or a lean-to.' };
  const host = villageHost(recipe);
  return { hosts: host ? [host] : [], reason: host ? null : 'This house stands on a plinth, and a wing beside it would have no way in.' };
}
