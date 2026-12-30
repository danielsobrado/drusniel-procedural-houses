import type { HouseRecipe } from '../HouseRecipe';
import { clamp, isEdited, normalizeHouseEdits, RULES, snap, type HouseEdits, type HouseEditsInput, type HouseExtension, type HouseStretch } from './edits';
import { COTTAGE_WING, hasOwnWing, settled, stretched, withExtension, withStretch } from './editHouse';
import { hostsOf, isAcross, outer, outOfHost, volumesOf, type Host, type Volume } from './hosts';
import { isRound, moveOf, roundPart, turnOf, type Ground } from './roundParts';
import { labelOf, narrowest, pullExtension, topOf } from './rules';
import { refusal } from './shapeEdits';
import { stopsOf, type PartStop } from './stops';

type Triple = readonly [number, number, number];
export type PartMeasure = 'width' | 'depth' | 'place' | 'ridge' | 'height';

/** What a pull came to. */
export interface Pulled {
  readonly edits: HouseEdits;
  /** Where the measure stands now: short of what was asked for when something was in the way. */
  readonly value: number;
  readonly conflict: string | null;
}

/** One measure of a part, and where on the house it is taken hold of. */
export interface PartGrip {
  readonly measure: PartMeasure;
  readonly label: string;
  readonly value: number;
  readonly limits: readonly [number, number];
  readonly at: Triple;
  readonly axis: Triple;
  /** Metres it travels for one of its value. 1 unless said otherwise. */
  readonly rate?: number;
  /** Values at which it meets something of the house: under the eaves, at a corner, level with another part. They may lie off the grid. */
  readonly stops: readonly PartStop[];
  /** The edits after this measure was pulled to a value, in metres. Everything else stays. */
  pull(value: number): Pulled;
}

/** A ring round a tower: at its foot, under its eaves, or half way up its roof. Pulling one makes the tower wider. */
export interface PartRing {
  readonly kind: 'foot' | 'eaves' | 'roof';
  readonly points: readonly Triple[];
}

/** How a building goes over the ground, from where it was designed. */
export interface PartMove {
  readonly at: Triple;
  readonly value: readonly [number, number];
  /** What that place meets of the buildings near it. */
  meets(to: readonly [number, number]): (PartStop & { readonly at: readonly [number, number] }) | null;
  /** The edits after it was moved there. With `joins` it is taken to what it nearly meets. */
  pull(to: readonly [number, number], joins: boolean): { readonly edits: HouseEdits; readonly value: readonly [number, number]; readonly conflict: string | null; readonly joint: PartStop | null };
}

/** How a building is rotated in place on the ground, in degrees from where it was designed. */
export interface PartTurn {
  readonly at: Triple;
  readonly centre: Triple;
  readonly value: number;
  /** The edits after it was turned to `asked` degrees. With `joins` it snaps to 15° steps. */
  pull(asked: number, joins: boolean): { readonly edits: HouseEdits; readonly value: number; readonly conflict: string | null };
}

/** A part of a house that can be changed by hand. */
export interface EditablePart {
  readonly id: string;
  readonly label: string;
  /** `house` for what was designed, the rest for what was added. */
  readonly kind: 'house' | 'wing' | 'lean-to';
  readonly grips: readonly PartGrip[];
  /** Its walls, in the frame of the house: the outline that is shown while it is pulled. */
  readonly outline: readonly Triple[];
  /** The edges of its walls and its roof, to draw it as a frame. */
  readonly frame: readonly (readonly [Triple, Triple])[];
  /** Rings round it, when it is round. They are drawn in place of a frame. */
  readonly rings?: readonly PartRing[];
  /** How it is moved over the ground, or null when it stays. */
  readonly move?: PartMove | null;
  readonly turn?: PartTurn | null;
  /** Why it has no further storey, or null when it can have one. */
  readonly raise: string | null;
  /** It stands open on posts. */
  readonly posts: boolean;
}

const WAIST = 1.1;

/** Directions of a host in the frame of the house. */
const ways = ({ turn }: Host): { x: Triple; z: Triple } => {
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return { x: [cos, 0, sin], z: [-sin, 0, cos] };
};
const negative = ([x, y, z]: Triple): Triple => [-x, -y, -z];
const UP: Triple = [0, 1, 0];

function outlineOf(host: Host, x0: number, x1: number, z0: number, z1: number, y: number): Triple[] {
  return ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).map(([x, z]) => { const [wx, wz] = outOfHost(host, x, z); return [wx, y, wz] as const; });
}

type Place = (along: number, away: number, y: number) => Triple;

/** Edges of a box of walls under a roof whose ridge runs from one place to another. `a` and `b` are its two ends across. */
function frameOf(place: Place, [a0, a1, b0, b1]: readonly [number, number, number, number], tops: readonly [number, number], ridge: readonly [Triple, Triple] | null, alongB: boolean): (readonly [Triple, Triple])[] {
  const corners = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]] as const;
  const at = (index: number, y: number): Triple => place(...corners[index % 4]!, y);
  const top = (index: number): Triple => at(index, corners[index % 4]![1] === b0 ? tops[0] : tops[1]);
  const walls = [0, 1, 2, 3].flatMap((index) => [[at(index, 0.03), at(index + 1, 0.03)], [top(index), top(index + 1)], [at(index, 0.03), top(index)]] as const);
  if (!ridge) return walls;
  const ends = alongB ? [0, 0, 1, 1] : [0, 1, 1, 0];
  return [...walls, ridge, ...ends.map((end, index) => [top(index), ridge[end]!] as const)];
}

/** Steps from where it stands towards `value` for as long as `allowed`, which gives the reason against a step. */
function reach(start: number, value: number, allowed: (value: number) => string | null): { value: number; conflict: string | null } {
  let conflict = allowed(value);
  if (!conflict) return { value, conflict };
  const way = Math.sign(value - start);
  let last = start;
  for (let step = 1; way !== 0; step += 1) {
    const next = snap(start + way * step * RULES.snap);
    if (way > 0 ? next >= value : next <= value) break;
    const met = allowed(next);
    if (met) {
      conflict = met;
      break;
    }
    last = next;
  }
  return { value: last, conflict };
}

function extensionPart(host: Host, edits: HouseEdits, extension: HouseExtension, standing: readonly HouseExtension[]): EditablePart {
  const { id, kind, side, at, width, depth, rise } = extension;
  const { x, z } = ways(host);
  const across = isAcross(side);
  const out = side === 'front' || side === 'right' ? 1 : -1;
  const face = (out * (across ? host.depth : host.width)) / 2;
  const place = (along: number, away: number, y: number): Triple => {
    const [wx, wz] = outOfHost(host, across ? along : face + out * away, across ? face + out * away : along);
    return [wx, host.floor + y, wz];
  };
  const along = across ? x : z;
  const outwards = out > 0 ? (across ? z : x) : negative(across ? z : x);
  const top = topOf(host, extension);
  const rules = RULES.kinds[kind];
  const stops = stopsOf(host, extension, standing, place);
  const grip = (measure: keyof typeof stops, label: string, value: number, limits: readonly number[], position: Triple, axis: Triple, change: (value: number) => HouseExtension, read: (extension: HouseExtension) => number): PartGrip => ({
    measure, label, value, limits: limits as unknown as readonly [number, number], at: position, axis, stops: stops[measure],
    pull: (asked) => {
      const joined = stops[measure].some((stop) => Math.abs(stop.value - asked) < 1e-6);
      const { extension: made, conflict } = pullExtension(host, extension, change, value, joined ? asked : snap(asked), standing);
      const reached = read(made as HouseExtension);
      // The last step of the grid may end a little short of what it would meet there.
      const last = conflict ? stops[measure].find((stop) => (stop.value - reached) * Math.sign(asked - reached) > 0 && Math.abs(stop.value - reached) < RULES.snap) : undefined;
      return last ? { edits: withExtension(edits, change(last.value)), value: last.value, conflict } : { edits: withExtension(edits, made as HouseExtension), value: reached, conflict };
    }
  });
  const half = (across ? host.width : host.depth) / 2;
  const [g0, g1] = [at - width / 2, at + width / 2];
  const plan = across
    ? [g0, g1, Math.min(face, face + out * depth), Math.max(face, face + out * depth)] as const
    : [Math.min(face, face + out * depth), Math.max(face, face + out * depth), g0, g1] as const;
  const waist = Math.min(WAIST, top * 0.55);
  return {
    id, label: labelOf(extension), kind, posts: extension.posts === true, outline: outlineOf(host, ...plan, host.floor + 0.03),
    frame: kind === 'wing'
      ? frameOf(place, [g0, g1, 0, depth], [top, top], [place(at, 0, top + rise), place(at, depth, top + rise)], true)
      : frameOf(place, [g0, g1, 0, depth], [top + rise, top], null, true),
    raise: kind === 'lean-to' ? 'A lean-to has one storey.' : host.tops.length < 2 ? 'The house has one storey, and a wing is no taller.' : null,
    grips: [
      // The end away from the grip stays where it is.
      grip('width', 'Width', width, [narrowest(host, kind), rules.width[1]!], place(g1, depth / 2, waist), along, (value) => ({ ...extension, width: value, at: at + (value - width) / 2 }), (made) => made.width),
      grip('depth', 'Length', depth, rules.depth, place(at, depth, waist), outwards, (value) => ({ ...extension, depth: value }), (made) => made.depth),
      grip('place', 'Place', at, [-half, half], place(g0, depth / 2, waist), along, (value) => ({ ...extension, at: value }), (made) => made.at),
      grip('ridge', kind === 'wing' ? 'Ridge' : 'Roof', rise, rules.rise, place(at, kind === 'wing' ? depth / 2 : 0.1, top + rise), UP, (value) => ({ ...extension, rise: value }), (made) => made.rise)
    ]
  };
}

/** What the grips of a part of the house itself read and write. */
interface Own {
  readonly id: string;
  readonly label: string;
  readonly box: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number };
  readonly top: number;
  readonly rise: number;
  /** The way its ridge runs, and how far a hipped one ends before the wall. Null for a flat roof. */
  readonly ridge: { readonly along: 'x' | 'z'; readonly short: number } | null;
  /** Heights over its own floor of the other ridges of the house. */
  readonly others: readonly { readonly label: string; readonly y: number; readonly at: Triple }[];
  readonly limits: Readonly<Record<'width' | 'depth' | 'ridge', readonly number[]>>;
  readonly refuses: (stretch: HouseStretch) => string | null;
  /** False for walls that nothing can pull: round, leaning, broken or raised ones. */
  readonly pulls: boolean;
}

const DESIGNED = 'Its storeys are part of the design.';

function ownPart(host: Host, edits: HouseEdits, { id, label, box, top, rise, ridge, others, limits, refuses, pulls }: Own): EditablePart {
  const { x, z } = ways(host);
  const now = edits.stretches[id] ?? {};
  const waist = Math.min(WAIST, top * 0.55);
  const [mx, mz] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
  const at = (u: number, v: number, y: number): Triple => { const [wx, wz] = outOfHost(host, u, v); return [wx, y, wz]; };
  const grip = (measure: PartMeasure, way: 'right' | 'front' | 'rise', name: string, value: number, bounds: readonly number[], position: Triple, axis: Triple): PartGrip => ({
    measure, label: name, value, limits: bounds as unknown as readonly [number, number], at: position, axis,
    stops: measure !== 'ridge' ? [] : others.map(({ label: other, y, at: there }) => ({ value: Number((y - top).toFixed(3)), label: `level with ${other}`, line: [at(mx, mz, y), there] as const }))
      .filter((stop) => stop.value > bounds[0]! && stop.value < bounds[1]! && !refuses({ ...now, rise: Number(((now.rise ?? 0) + stop.value - value).toFixed(3)) })),
    pull: (asked) => {
      const stretch = (size: number): HouseStretch => ({ ...now, [way]: Number(((now[way] ?? 0) + size - value).toFixed(3)) });
      const { value: reached, conflict } = reach(value, clamp(asked, bounds), (size) => refuses(stretch(size)));
      return { edits: withStretch(edits, id, stretch(reached)), value: reached, conflict };
    }
  });
  const ends = !ridge ? null : ridge.along === 'x'
    ? [at(box.x0 + ridge.short, mz, top + rise), at(box.x1 - ridge.short, mz, top + rise)] as const
    : [at(mx, box.z0 + ridge.short, top + rise), at(mx, box.z1 - ridge.short, top + rise)] as const;
  return {
    id, label, kind: 'house', posts: false, raise: DESIGNED, outline: outlineOf(host, box.x0, box.x1, box.z0, box.z1, 0.03),
    frame: frameOf(at, [box.x0, box.x1, box.z0, box.z1], [top, top], ends, ridge?.along === 'z'),
    grips: !pulls ? [] : [
      grip('width', 'right', 'Width', box.x1 - box.x0, limits.width, at(box.x1, mz, waist), x),
      grip('depth', 'front', 'Length', box.z1 - box.z0, limits.depth, at(mx, box.z1, waist), z),
      grip('ridge', 'rise', 'Ridge', rise, limits.ridge, at(mx, mz, top + rise), UP)
    ].map((entry) => ({ ...entry, value: Number(entry.value.toFixed(3)) }))
  };
}

function ownParts(recipe: HouseRecipe, designed: HouseRecipe, hosts: readonly Host[], edits: HouseEdits): EditablePart[] {
  const { least, most, ridge } = RULES.stretch;
  if (volumesOf(recipe).length > 0) {
    const originals = volumesOf(designed);
    const ground: Ground = { designed: originals, standing: volumesOf(recipe), edits };
    // Towers without a room to build against are taken hold of all the same.
    const others = volumesOf(recipe).filter((volume) => isRound(volume) && !hosts.some(({ id }) => id === volume.id)).map(({ id }) => roundPart(ground, id, DESIGNED));
    return [...hosts.map((host) => {
      const volume = volumesOf(recipe).find(({ id }) => id === host.id) as Volume;
      if (isRound(volume)) return roundPart(ground, host.id, DESIGNED);
      const { width, depth } = outer(volume);
      const walls = volume.thickness;
      const { family, axis } = volume.roof;
      return { move: host.pulls ? moveOf(ground, host.id) : null, turn: host.pulls ? turnOf(ground, host.id) : null, ...ownPart(host, edits, {
        id: host.id, label: host.label, pulls: host.pulls, box: { x0: -width / 2, x1: width / 2, z0: -depth / 2, z1: depth / 2 }, top: volume.height, rise: volume.roof.rise,
        ridge: family === 'gable' || family === 'hip' ? { along: axis === 'width' ? 'x' : 'z', short: family === 'hip' ? Math.min(width, depth) / 2 - 0.05 : 0 } : null,
        others: hosts.filter((other) => other !== host && other.pulls).map((other) => ({ label: other.label, y: other.ridge + other.floor - host.floor, at: [other.at[0], other.ridge + other.floor, other.at[1]] as const })),
        limits: { width: [least + walls, most + walls], depth: [least + walls, most + walls], ridge },
        refuses: (stretch) => refusal(originals.find(({ id }) => id === host.id)!, originals, stretch)
      }) };
    }), ...others];
  }
  const [host] = hosts;
  const wing = host?.blocks.find(({ what }) => what === 'Front wing');
  if (!host || !wing || !hasOwnWing(recipe)) return [];
  const [mx, mz, top] = [(wing.x0 + wing.x1) / 2, (wing.z0 + wing.z1) / 2, host.tops.at(-1)!];
  const { width, depth, ridge: rises } = RULES.wing;
  const rise = (host.roofAt(mx, mz) ?? top) - top;
  return [ownPart(host, edits, {
    id: COTTAGE_WING, label: 'Front wing', pulls: true, box: wing, top, rise, ridge: { along: 'z', short: 0 }, others: [],
    // Beside it the house keeps its stair and its door, and its ridge stays the higher.
    limits: { width: [width[0]!, Math.min(width[1]!, host.width - 2.6)], depth, ridge: [rises[0]!, Math.min(rises[1]!, host.ridge - RULES.ridge - top)] },
    refuses: () => null
  })];
}

/**
 * What can be changed by hand on a house, given as it was designed together with its edits so far. When there is nothing,
 * `reason` says why.
 */
export function editableParts(recipe: HouseRecipe, input: HouseEditsInput): { readonly parts: readonly EditablePart[]; readonly reason: string | null } {
  const edits = normalizeHouseEdits(input);
  const { recipe: pulled, hosts } = isEdited(edits) ? stretched(recipe, edits) : { recipe, hosts: hostsOf(recipe).hosts };
  const standing = settled(hosts, edits.extensions);
  const added = standing.map((extension) => extensionPart(hosts.find(({ id }) => id === extension.host)!, edits, extension, standing));
  const parts = [...ownParts(pulled, recipe, hosts, edits), ...added];
  return { parts, reason: hosts.length > 0 ? null : hostsOf(pulled).reason };
}
