import { normalizeShapeVolume } from '../../kernel/workshop/shapes/ShapeVolume.js';
import { planRegisteredShape } from '../../kernel/workshop/shapes/ShapeRegistry.js';
import { createShapeWallSurface } from '../../kernel/workshop/shapes/ShapeWallSurface.js';
import { clamp, RULES, type HouseStretch } from './edits';
import { intoHost, outOfHost, type Volume } from './hosts';

type Point = readonly [number, number];
type Opening = Volume['openings'][number];
interface WallSurface { point(distance: number, y: number, offset: number): readonly [number, number, number]; readonly length: number }

/** Whether a volume is a round or a many-sided building on the ground, whole and walled. */
export const isRound = ({ kind, footprint, elevation, posts, ruin }: Volume): boolean => kind === 'curved-volume' && ['oval', 'polygon'].includes(footprint.family) && elevation <= 0.05 && !posts && !ruin?.amount;

/** Whether its walls can be made higher: those with steps in them have their heights by design. */
export const canGrow = ({ stages }: Volume): boolean => !stages?.length;

const isDoor = ({ role }: Opening): boolean => role === 'door' || role === 'arch';
const inFront = (volume: Volume): { at: Point; turn: number } => ({ at: volume.position, turn: volume.rotation });
const round = (value: number): number => Number(value.toFixed(4));

interface Plan { readonly boundary: readonly Point[] }

/** One result for every volume, for as long as somebody holds it. While one is pulled the others stay the same. */
function remembered<K extends object, V>(make: (key: K) => V): (key: K) => V {
  const known = new WeakMap<K, V>();
  return (key) => {
    let value = known.get(key);
    if (value === undefined) known.set(key, value = make(key));
    return value;
  };
}

const planOf = remembered((volume: Volume): Plan => planRegisteredShape(volume as never) as unknown as Plan);

/** The surface of the walls of a volume, by metres along it. */
export const wallSurface = remembered((volume: Volume): WallSurface => createShapeWallSurface(planOf(volume) as never) as unknown as WallSurface);

/** How far a round volume can be changed. One that was designed smaller than that may stay as small. */
export function rangeOf({ footprint, height, roof }: Volume): Readonly<Record<'wide' | 'tall' | 'rise', readonly [number, number]>> {
  const from = ([low, high]: readonly number[], designed: number): readonly [number, number] => [Math.min(low!, designed), Math.max(high!, designed)];
  const { round: rules } = RULES;
  return { wide: from(rules.width, footprint.width), tall: from(rules.height, height), rise: from(rules.ridge, roof.rise) };
}

/** Openings that still have their own stretch of wall, doors before windows. */
function apart(openings: readonly Opening[], length: number): Opening[] {
  const kept: Opening[] = [];
  for (const opening of [...openings].sort((a, b) => Number(isDoor(b)) - Number(isDoor(a)))) {
    const crowded = kept.some((other) => {
      const away = Math.abs(opening.at - other.at) * length;
      return Math.min(away, length - away) < (opening.width + other.width) / 2 + 0.2 && opening.bottom < other.bottom + other.height && other.bottom < opening.bottom + opening.height;
    });
    if (!crowded) kept.push(opening);
  }
  return openings.filter((opening) => kept.includes(opening));
}

/** Makes a round volume wider, higher or steeper. Openings keep their direction and their size. */
export function growRound(volume: Volume, { wide = 0, tall = 0, rise = 0 }: HouseStretch): Volume {
  if (!wide && !tall && !rise) return volume;
  const { width, depth } = volume.footprint;
  const range = rangeOf(volume);
  const share = clamp(width + wide, range.wide) / width;
  const height = canGrow(volume) ? clamp(volume.height + tall, range.tall) : volume.height;
  const storey = volume.height / volume.levels;
  const levels = Math.max(1, Math.round(height / storey));
  const footprint = { ...volume.footprint, width: round(width * share), depth: round(depth * share) };
  const grown: Volume = { ...volume, footprint, height, levels, thickness: Math.min(volume.thickness, Math.min(footprint.width, footprint.depth) / 5), roof: { ...volume.roof, rise: volume.roof.family === 'flat' ? volume.roof.rise : clamp(volume.roof.rise + rise, range.rise) } };
  // A further storey has the windows of the one below it.
  const top = volume.openings.filter((opening) => !isDoor(opening) && opening.bottom >= storey * (volume.levels - 1));
  const more = Array.from({ length: Math.max(0, levels - volume.levels) }, (_, index) => top.map((opening) => ({ ...opening, id: `${opening.id}-up-${index + 1}`, bottom: opening.bottom + storey * (index + 1) }))).flat();
  const fits = ({ bottom, height: own }: { readonly bottom: number; readonly height: number }): boolean => bottom + own <= height - 0.25;
  const openings = [...volume.openings, ...more].filter((opening) => isDoor(opening) || fits(opening));
  return {
    ...grown, openings: share < 1 ? apart(openings, wallSurface(grown).length) : openings,
    features: volume.features.flatMap((feature) => (feature.kind === 'dormer' || height === volume.height || fits(feature) ? [feature] : []))
  };
}

const wrapDegrees = (degrees: number): number => {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : Number(wrapped.toFixed(3));
};

/** Puts a volume somewhere else on the ground, or turns it in degrees. */
export const moved = (volume: Volume, { x = 0, z = 0, turn = 0 }: HouseStretch): Volume => (
  x || z || turn
    ? {
        ...volume,
        ...(x || z ? { position: [round(volume.position[0] + x), round(volume.position[1] + z)] as const } : {}),
        ...(turn ? { rotation: wrapDegrees(volume.rotation + turn) } : {})
      }
    : volume
);

interface Line { readonly position: Point; readonly rotation: number; readonly elevation: number; readonly length?: number; readonly path?: unknown }

/** What ends in a volume, or stands on top of it, goes with it when it is moved or made wider. Everything else stays. */
export function carried<T extends Volume>(entry: T, from: Volume, to: Volume): T {
  const share = to.footprint.width / from.footprint.width;
  const within = (point: Point): boolean => {
    const [u, v] = intoHost(inFront(from), ...point).map(Math.abs) as [number, number];
    const [w, d] = [(from.footprint.width + from.thickness) / 2 + 0.35, (from.footprint.depth + from.thickness) / 2 + 0.35];
    return from.footprint.family === 'rounded' ? u <= w && v <= d : Math.hypot(u / w, v / d) <= 1;
  };
  const taken = (point: Point): Point => {
    if (!within(point)) return point;
    const [u, v] = intoHost(inFront(from), ...point);
    return outOfHost(inFront(to), u * share, v * share).map(round) as unknown as Point;
  };
  const line = entry as unknown as Line;
  if (line.length === undefined) {
    // The column of a fountain stands on the ground, but in the middle of its basin.
    const centred = Math.hypot(entry.position[0] - from.position[0], entry.position[1] - from.position[1]) < 0.3 && entry.footprint?.width < from.footprint.width;
    if (entry.kind !== 'curved-volume' || !(entry.elevation >= 0.5 || centred) || !within(entry.position)) return entry;
    const lifted = entry.elevation >= from.height - 0.5 ? round(entry.elevation + to.height - from.height) : entry.elevation;
    const turned = to.rotation !== from.rotation ? wrapDegrees(entry.rotation + to.rotation - from.rotation) : entry.rotation;
    return { ...entry, position: taken(entry.position), elevation: lifted, rotation: turned };
  }
  if (line.path) return entry;
  const [cos, sin, half] = [Math.cos((line.rotation * Math.PI) / 180), Math.sin((line.rotation * Math.PI) / 180), line.length / 2];
  const [x, z] = line.position;
  const ends: readonly [Point, Point] = [[x - cos * half, z - sin * half], [x + cos * half, z + sin * half]];
  const [a, b] = [taken(ends[0]), taken(ends[1])];
  if (a === ends[0] && b === ends[1]) return entry;
  return { ...entry, position: [round((a[0] + b[0]) / 2), round((a[1] + b[1]) / 2)], length: round(Math.hypot(b[0] - a[0], b[1] - a[1])), rotation: Number(((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI).toFixed(3)) };
}

/** Whether a place on the ground is inside the walls of a volume. */
function encloses(volume: Volume, [x, z]: Point): boolean {
  const { boundary } = planOf(volume);
  let inside = false;
  boundary.forEach(([ax, az], index) => {
    const [bx, bz] = boundary[(index + 1) % boundary.length]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside;
}

/** The building that stands before an opening, `beside` its middle and `out` from its wall. */
function standsBefore(volume: Volume, { at, bottom, height }: Opening, surface: WallSurface, all: readonly Volume[], beside: number, out: number): Volume | null {
  const distance = (((at * surface.length + beside) % surface.length) + surface.length) % surface.length;
  const [x, , z] = surface.point(distance, bottom, volume.thickness / 2 + out);
  const [low, high] = [volume.elevation + bottom, volume.elevation + bottom + height];
  return all.find((other) => other !== volume && other.kind === 'curved-volume' && !other.posts && other.elevation < high && other.elevation + other.height > low + 0.4 && encloses(other, [x, z])) ?? null;
}

const buildings = (all: readonly Volume[]): Volume[] => all.filter(({ kind }) => kind === 'curved-volume');

/** What stands before openings of a set of volumes, by the volume, the opening and the place before it: its middle, its sides, and a step away. */
function lookFor(all: readonly Volume[], doors: boolean): Map<string, Volume> {
  const found = new Map<string, Volume>();
  for (const volume of buildings(all)) {
    const openings = volume.openings.filter((opening) => isDoor(opening) === doors);
    if (openings.length === 0) continue;
    const surface = wallSurface(volume);
    for (const opening of openings) {
      const side = opening.width / 2 + (doors ? 0.1 : 0);
      for (const beside of [-side, 0, side]) for (const out of doors ? [0.15, 1] : [0.15]) {
        const other = standsBefore(volume, opening, surface, all, beside, out);
        if (other) found.set(`${volume.id}/${opening.id} ${beside.toFixed(1)} ${out}`, other);
      }
    }
  }
  return found;
}

const blockedDoors = remembered((all: readonly Volume[]) => lookFor(all, true));
const blindWindows = remembered((all: readonly Volume[]) => lookFor(all, false));

/** Windows that have come to look into another building are left out. Those that did by design stay. */
export function withoutBlind(all: readonly Volume[], designed: readonly Volume[]): readonly Volume[] {
  const [now, before] = [blindWindows(all), blindWindows(designed)];
  const blind = new Set([...now.keys()].filter((key) => !before.has(key)).map((key) => key.split(' ')[0]!));
  if (blind.size === 0) return all;
  return all.map((volume) => (volume.kind === 'curved-volume' && volume.openings.some(({ id }) => blind.has(`${volume.id}/${id}`)) ? { ...volume, openings: volume.openings.filter(({ id }) => !blind.has(`${volume.id}/${id}`)) } : volume));
}

/** Why a volume cannot stand as it was changed among the others, or null when it can. */
export function groundRefusal(all: readonly Volume[], id: string, designed: readonly Volume[]): string | null {
  const volume = all.find((entry) => entry.id === id)!;
  if (volume.openings.some((opening) => isDoor(opening) && opening.bottom + opening.height > volume.height - 0.25)) return 'The door needs its height.';
  const known = blockedDoors(designed);
  for (const [key, other] of blockedDoors(all)) if (!known.has(key)) return other.id === id ? `${other.label} would stand before a door.` : `The door would open into ${other.label}.`;
  for (const entry of all) {
    const { length } = entry as unknown as Line;
    if (length !== undefined && length < 1 && ((designed.find((other) => other.id === entry.id) as unknown as Line | undefined)?.length ?? 1) >= 1) return `${entry.label} would be too short.`;
  }
  try {
    normalizeShapeVolume(volume);
  } catch {
    return 'It cannot be built like that.';
  }
  return null;
}

/** All volumes after one was made wider, higher or moved. */
export function regrounded(all: readonly Volume[], volume: Volume, stretch: HouseStretch): readonly Volume[] {
  const to = moved(isRound(volume) ? growRound(volume, stretch) : volume, stretch);
  return to === volume ? all : all.map((entry) => (entry === volume ? to : carried(entry, volume, to)));
}
