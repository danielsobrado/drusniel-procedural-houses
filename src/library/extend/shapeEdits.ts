import { clamp, RULES, type HouseExtension, type HouseSide, type HouseStretch } from './edits';
import { before, intoHost, isAcross, outer, outOfHost, type Host, type Volume } from './hosts';
import { placeOf, shareAt, straight } from './perimeter';
import { layPosts, postBeams } from '../../kernel/workshop/village/PostLayout.js';
import { groundOf, hasRoom, labelOf, overWall, postsOf, topOf } from './rules';

/** The least width of a wall's middle line that the generator builds. */
const LEAST = 2.01;
/** The generator takes no wall thicker than this share of its building. */
const THICKEST = 1 / 5;
/** How far the middle line of the last wall of an extension lies behind that of the house's wall. The two are cut to each other, and one room is left. */
const BITE = 0.1;

type Opening = Volume['openings'][number];

/** Further windows along a stretch of wall that has come free: as many whole bays as fit, evenly. */
function bays(volume: Volume, side: HouseSide, from: number, to: number, like: Opening | undefined): Opening[] {
  const { room, gap } = RULES.bay;
  const width = like?.width ?? 0;
  const free = to - from;
  if (!like || free < room) return [];
  const count = Math.floor((free + gap) / (width + gap * 2 + gap));
  return Array.from({ length: Math.max(1, count) }, (_, index) => ({
    ...like, id: `bay-${side}-${index + 1}`, at: Number(shareAt(volume.footprint, side, from + (free * (index + 0.5)) / Math.max(1, count)).toFixed(5))
  }));
}

/** Pulls walls of one volume out. What stands on the other walls, and every door, stays where it is on the ground. */
export function stretchVolume(volume: Volume, { front = 0, back = 0, left = 0, right = 0, rise = 0 }: HouseStretch): Volume {
  const [low, high] = [RULES.stretch.least, RULES.stretch.most];
  const footprint = { ...volume.footprint, width: clamp(volume.footprint.width + left + right, [low, high]), depth: clamp(volume.footprint.depth + front + back, [low, high]) };
  const middle = [(right - left) / 2, (front - back) / 2] as const;
  const position = outOfHost({ at: volume.position, turn: volume.rotation }, ...middle).map((value) => Number(value.toFixed(4))) as [number, number];
  const next: Volume = { ...volume, footprint, position, roof: { ...volume.roof, rise: clamp(volume.roof.rise + rise, RULES.stretch.ridge) } };
  const moved = <T extends { readonly at: number; readonly width: number }>(entry: T): T[] => {
    const { side, along } = placeOf(volume.footprint, entry.at);
    if (!side) return [entry];
    const now = along - middle[isAcross(side) ? 0 : 1];
    return Math.abs(now) + entry.width / 2 > straight(footprint, side) / 2 ? [] : [{ ...entry, at: Number(shareAt(footprint, side, now).toFixed(5)) }];
  };
  const kept = volume.openings.flatMap(moved);
  const added = (['front', 'back', 'left', 'right'] as const).flatMap((side) => {
    const [least, most] = isAcross(side) ? [left, right] : [back, front];
    if (least <= 0 && most <= 0) return [];
    const row = kept.map((opening) => ({ opening, ...placeOf(footprint, opening.at) })).filter((entry) => entry.side === side);
    const window = row.find(({ opening }) => opening.role === 'window' && opening.bottom < volume.height / volume.levels)?.opening;
    const half = straight(footprint, side) / 2 - RULES.corner;
    const ends = row.flatMap(({ along, opening }) => [along - opening.width / 2, along + opening.width / 2]);
    const { gap } = RULES.bay;
    return [
      ...(most > 0 ? bays(next, side, Math.max(-half, ...ends) + gap / 2, half, window) : []),
      ...(least > 0 ? bays(next, side, -half, Math.min(half, ...ends) - gap / 2, window).map((bay) => ({ ...bay, id: `${bay.id}-low` })) : [])
    ];
  });
  return { ...next, openings: [...kept, ...added], features: volume.features.flatMap(moved) };
}

/** Doors that a stretch would leave without a wall, by name. */
function lostDoors(volume: Volume, stretch: HouseStretch): string[] {
  const kept = new Set(stretchVolume(volume, stretch).openings.map(({ id }) => id));
  return volume.openings.filter(({ id, role }) => (role === 'door' || role === 'arch') && !kept.has(id)).map(({ id }) => id);
}

interface Line { readonly id: string; readonly kind: string; readonly position: readonly [number, number]; readonly rotation: number; readonly length?: number; readonly path?: unknown }

/** Whatever stands before a wall that is pulled goes with it: garden walls grow, paths and other buildings move. */
export function follow<T extends Line>(entry: T, volume: Volume, { front = 0, back = 0, left = 0, right = 0 }: HouseStretch): T {
  const frame = { at: volume.position, turn: volume.rotation };
  const size = outer(volume);
  const shifted = ([x, z]: readonly [number, number]): [number, number] => {
    const [u, v] = intoHost(frame, x, z);
    const [w, d] = [size.width / 2 - 0.3, size.depth / 2 - 0.3];
    return outOfHost(frame, u + (u > w ? right : u < -w ? -left : 0), v + (v > d ? front : v < -d ? -back : 0));
  };
  const round = (value: number): number => Number(value.toFixed(4));
  if (entry.length === undefined || entry.path) return { ...entry, position: shifted(entry.position).map(round) };
  const [cos, sin, half] = [Math.cos((entry.rotation * Math.PI) / 180), Math.sin((entry.rotation * Math.PI) / 180), entry.length / 2];
  const [x, z] = entry.position;
  const [a, b] = [shifted([x - cos * half, z - sin * half]), shifted([x + cos * half, z + sin * half])];
  return {
    ...entry, position: [round((a[0] + b[0]) / 2), round((a[1] + b[1]) / 2)], length: round(Math.hypot(b[0] - a[0], b[1] - a[1])),
    rotation: Number(((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI).toFixed(3))
  };
}

/** The shortest and the longest wall that is built. */
const WALLS = [1, 32] as const;

/** Why the walls of a volume cannot be pulled so far, or null when they can. */
export function refusal(volume: Volume, all: readonly Volume[], stretch: HouseStretch): string | null {
  if (lostDoors(volume, stretch).length > 0) return 'The door needs its wall.';
  for (const entry of all) {
    if (entry === volume) continue;
    const { length } = follow(entry as Volume & Line, volume, stretch);
    if (length !== undefined && (length < WALLS[0] || length > WALLS[1])) return `${entry.label} would be too ${length < WALLS[0] ? 'short' : 'long'}.`;
  }
  return null;
}

/** How far into the house, from its wall, its roof has climbed over `ridge`: there a lower ridge ends. */
function runIn(host: Host, { side, at }: HouseExtension, ridge: number): number {
  const deep = (isAcross(side) ? host.depth : host.width) / 2;
  const way = side === 'front' || side === 'right' ? 1 : -1;
  for (let s = 0.02; s < deep; s += 0.05) {
    const out = way * (deep - s);
    if ((host.roofAt(isAcross(side) ? at : out, isAcross(side) ? out : at) ?? 0) >= ridge) return s;
  }
  return deep;
}

/** The volume of an extension, in the manner of the one it stands against. */
export function extensionVolume(volume: Volume, host: Host, extension: HouseExtension): Volume {
  const { id, kind, side, width, depth, rise, storeys, at } = extension;
  const leans = kind === 'lean-to';
  const thickness = leans ? 0.2 : Math.min(volume.thickness, Math.floor((width * 100 - 0.5) / (1 + 1 / THICKEST)) / 100);
  const top = topOf(host, extension);
  const drawn = host.setBack(side, at - width / 2, at + width / 2, top + (leans ? rise : 0));
  const bite = Math.max(drawn + (volume.thickness + thickness) / 2 + BITE, Math.max(LEAST, thickness / THICKEST + 0.01) + thickness - depth, leans ? 0 : runIn(host, extension, top + rise) + 0.1);
  const { x0, x1, z0, z1 } = groundOf(host, { ...extension, depth });
  const inside = before(host, side, at - width / 2, at + width / 2, -bite);
  const [low, high] = [[Math.min(x0, inside.x0), Math.min(z0, inside.z0)], [Math.max(x1, inside.x1), Math.max(z1, inside.z1)]] as const;
  const position = outOfHost(host, (low[0]! + high[0]!) / 2, (low[1]! + high[1]!) / 2).map((value) => Number(value.toFixed(4))) as [number, number];
  // A shed roof is high at the back or the left of its volume.
  const turned = leans && (side === 'back' || side === 'left');
  const footprint = { family: 'rounded', width: high[0]! - low[0]! - thickness, depth: high[1]! - low[1]! - thickness, cornerRadius: Math.min(volume.footprint.cornerRadius ?? 0.12, leans ? 0.12 : 0.6) };
  const made = {
    ...volume, id, label: labelOf(extension), position, rotation: volume.rotation + (turned ? (volume.rotation > 0 ? -180 : 180) : 0), footprint, thickness,
    height: top, levels: leans ? 1 : storeys, taper: 1, stages: [], ruin: undefined, chimney: false, features: [], openings: [], detailOverrides: [], suppressed: [], crown: { style: 'none' },
    roof: leans
      ? { family: 'shed', axis: isAcross(side) ? 'width' as const : 'depth' as const, rise: (rise * (depth + bite)) / depth, overhang: Math.min(0.35, volume.roof.overhang), sweep: 0, sag: 0.02, ...cover(volume) }
      : { ...volume.roof, family: 'gable', axis: isAcross(side) ? 'depth' as const : 'width' as const, rise, overhang: Math.min(0.5, volume.roof.overhang) },
    ...(leans ? { surface: 'planks', boarding: 'upright', facade: 'plain', base: { style: 'none' }, windowBoxes: false, quoins: false, beltCourses: false } : {})
  } as unknown as Volume;
  if (host.floor > 0) return { ...onStilts(host, extension, made), openings: windows(made, extension, volume, turned) };
  if (!extension.posts) return { ...made, openings: windows(made, extension, volume, turned) };
  return onPosts(volume, host, extension, made, turned);
}

/** Posts of an extension, from the frame of its wall to its own. */
function carriedBy(host: Host, { side, at, width, depth }: HouseExtension, made: Volume, feet: readonly (readonly [number, number])[]): Volume['posts'] {
  const face = (isAcross(side) ? host.depth : host.width) / 2;
  const out = side === 'front' || side === 'right' ? 1 : -1;
  const place = ([u, v]: readonly [number, number]): [number, number] => {
    const [along, away] = [at - width / 2 + u, out * (face + v)];
    const point = outOfHost(host, isAcross(side) ? along : away, isAcross(side) ? away : along);
    return intoHost({ at: made.position, turn: made.rotation }, ...point).map((value) => Number(value.toFixed(4))) as [number, number];
  };
  return { feet: feet.map(place), beams: (postBeams(width, depth) as [[number, number], [number, number]][]).map(([from, to]) => [...place(from), ...place(to)]) };
}

/** An extension of a house that stands above the ground: at the height of its floor, on posts of its own. */
const onStilts = (host: Host, extension: HouseExtension, made: Volume): Volume => ({
  ...made, elevation: host.floor, base: { style: 'none' }, terrace: 0, ivyDensity: 0,
  posts: carriedBy(host, extension, made, (layPosts(extension.width, extension.depth) ?? []) as [number, number][])
} as Volume);

/** The same volume on posts: open below its roof, or with its rooms lifted over a passage. */
function onPosts(volume: Volume, host: Host, extension: HouseExtension, made: Volume, turned: boolean): Volume {
  const { storeys } = extension;
  const posts = carriedBy(host, extension, made, postsOf(host, extension) ?? []);
  if (!hasRoom(extension)) return { ...made, posts, ivyDensity: 0, facade: 'plain', interior: 'none', base: { style: 'none' }, stages: [] } as Volume;
  const floor = host.tops[0]!;
  const raised = { ...made, posts, elevation: volume.elevation + floor, height: made.height - floor, levels: storeys - 1, base: { style: 'none' }, terrace: 0, ivyDensity: 0 } as Volume;
  return { ...raised, openings: windows(raised, { ...extension, storeys: storeys - 1 }, volume, turned) };
}

const cover = (volume: Volume): object => {
  const { cover: kind } = volume.roof as { cover?: string };
  return kind ? { cover: kind } : {};
};

/** Windows on the outer walls of an extension, one to a bay. */
function windows(made: Volume, { kind, side, depth, storeys }: HouseExtension, house: Volume, turned: boolean): Opening[] {
  const like = house.openings.find(({ role }) => role === 'window');
  const size = kind === 'lean-to' ? { bottom: 0.95, width: 0.6, height: 0.6 } : { bottom: 1, width: Math.min(like?.width ?? 0.85, 0.9), height: Math.min(like?.height ?? 1.1, made.height / made.levels - 1.3) };
  const flanks: readonly HouseSide[] = isAcross(side) ? ['left', 'right'] : ['back', 'front'];
  const far = side === 'front' || side === 'right' ? 1 : -1;
  const deep = (isAcross(side) ? made.footprint.depth : made.footprint.width) / 2;
  const facing: Readonly<Record<HouseSide, HouseSide>> = turned ? { front: 'back', back: 'front', left: 'right', right: 'left' } : { front: 'front', back: 'back', left: 'left', right: 'right' };
  const rows = [
    { wall: side, from: -straight(made.footprint, side) / 2, to: straight(made.footprint, side) / 2 },
    // Only what stands outside the house.
    ...flanks.map((wall) => ({ wall, from: far > 0 ? deep - depth : -deep, to: far > 0 ? deep : depth - deep }))
  ];
  const { gap } = RULES.bay;
  return rows.flatMap(({ wall, from, to }) => {
    const [low, high] = [from + RULES.corner, to - RULES.corner];
    const count = Math.min(4, Math.floor((high - low + gap) / (size.width + 0.5 + gap)));
    return Array.from({ length: kind === 'lean-to' ? 1 : storeys }, (_, storey) => Array.from({ length: Math.max(0, count) }, (_unused, bay): Opening => ({
      id: `${wall}-${storey + 1}-${bay + 1}`, role: 'window', ...(like && kind === 'wing' ? { profile: (like as unknown as { profile: string }).profile } : { profile: 'square' }),
      at: Number(shareAt(made.footprint, facing[wall], (turned ? -1 : 1) * (low + ((high - low) * (bay + 0.5)) / count)).toFixed(5)),
      ...size, bottom: size.bottom + (made.height * storey) / made.levels
    } as Opening))).flat();
  });
}

/** The windows of a house that no extension covers. */
export function uncovered(volume: Volume, host: Host, extensions: readonly HouseExtension[]): Volume {
  const covers = extensions.filter((entry) => entry.host === volume.id);
  if (covers.length === 0) return volume;
  const hidden = new Set(host.openings.filter((opening) => covers.some((entry) => entry.side === opening.side && opening.y1 > overWall(host, entry) && opening.y0 < topOf(host, entry) + (entry.kind === 'wing' ? entry.rise * 0.6 : 0)
    && Math.abs(entry.at - opening.along) < (entry.width + opening.width) / 2 + 0.15)).map(({ id }) => id));
  return hidden.size === 0 ? volume : { ...volume, openings: volume.openings.filter(({ id }) => !hidden.has(id)) };
}
