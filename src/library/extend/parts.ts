import type { HouseRecipe } from '../HouseRecipe';
import { clamp, isEdited, normalizeHouseEdits, RULES, snap, type HouseEdits, type HouseEditsInput, type HouseExtension, type HouseStretch } from './edits';
import { COTTAGE_WING, hasOwnWing, settled, stretched, withExtension, withStretch } from './editHouse';
import { hostsOf, isAcross, outer, outOfHost, volumesOf, type Host, type Volume } from './hosts';
import { labelOf, narrowest, pullExtension, topOf } from './rules';
import { refusal } from './shapeEdits';

type Triple = readonly [number, number, number];
export type PartMeasure = 'width' | 'depth' | 'place' | 'ridge';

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
  /** The edits after this measure was pulled to a value, in metres. Everything else stays. */
  pull(value: number): Pulled;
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
  const grip = (measure: PartMeasure, label: string, value: number, limits: readonly number[], position: Triple, axis: Triple, change: (value: number) => HouseExtension, read: (extension: HouseExtension) => number): PartGrip => ({
    measure, label, value, limits: limits as unknown as readonly [number, number], at: position, axis,
    pull: (asked) => {
      const { extension: made, conflict } = pullExtension(host, extension, change, value, snap(asked), standing);
      return { edits: withExtension(edits, made as HouseExtension), value: read(made as HouseExtension), conflict };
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
  readonly limits: Readonly<Record<'width' | 'depth' | 'ridge', readonly number[]>>;
  readonly refuses: (stretch: HouseStretch) => string | null;
  /** False for walls that nothing can pull: round, leaning, broken or raised ones. */
  readonly pulls: boolean;
}

function ownPart(host: Host, edits: HouseEdits, { id, label, box, top, rise, limits, refuses, pulls }: Own): EditablePart {
  const { x, z } = ways(host);
  const now = edits.stretches[id] ?? {};
  const waist = Math.min(WAIST, top * 0.55);
  const at = (u: number, v: number, y: number): Triple => { const [wx, wz] = outOfHost(host, u, v); return [wx, y, wz]; };
  const grip = (measure: PartMeasure, way: 'right' | 'front' | 'rise', name: string, value: number, bounds: readonly number[], position: Triple, axis: Triple): PartGrip => ({
    measure, label: name, value, limits: bounds as unknown as readonly [number, number], at: position, axis,
    pull: (asked) => {
      const stretch = (size: number): HouseStretch => ({ ...now, [way]: Number(((now[way] ?? 0) + size - value).toFixed(3)) });
      const { value: reached, conflict } = reach(value, clamp(asked, bounds), (size) => refuses(stretch(size)));
      return { edits: withStretch(edits, id, stretch(reached)), value: reached, conflict };
    }
  });
  const [mx, mz] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
  return {
    id, label, kind: 'house', posts: false, raise: 'Its storeys are part of the design.', outline: outlineOf(host, box.x0, box.x1, box.z0, box.z1, 0.03),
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
    return hosts.map((host) => {
      const volume = volumesOf(recipe).find(({ id }) => id === host.id) as Volume;
      const { width, depth } = outer(volume);
      const walls = volume.thickness;
      return ownPart(host, edits, {
        id: host.id, label: host.label, pulls: host.pulls, box: { x0: -width / 2, x1: width / 2, z0: -depth / 2, z1: depth / 2 }, top: volume.height, rise: volume.roof.rise,
        limits: { width: [least + walls, most + walls], depth: [least + walls, most + walls], ridge },
        refuses: (stretch) => refusal(originals.find(({ id }) => id === host.id)!, originals, stretch)
      });
    });
  }
  const [host] = hosts;
  const wing = host?.blocks.find(({ what }) => what === 'Front wing');
  if (!host || !wing || !hasOwnWing(recipe)) return [];
  const [mx, mz, top] = [(wing.x0 + wing.x1) / 2, (wing.z0 + wing.z1) / 2, host.tops.at(-1)!];
  const { width, depth, ridge: rises } = RULES.wing;
  const rise = (host.roofAt(mx, mz) ?? top) - top;
  return [ownPart(host, edits, {
    id: COTTAGE_WING, label: 'Front wing', pulls: true, box: wing, top, rise,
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
