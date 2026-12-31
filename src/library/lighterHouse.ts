import { writeAsBox } from './boxPieces';
import type { FullLevel, HouseLevel, HouseSlot } from './HouseMesh';
import type { HouseRecipe } from './HouseRecipe';
import { PartWriter, boundsOf, loosePieces, type OpenPart } from './meshPieces';

/** `shell` is built that light, not made so. */
type LighterLevel = Exclude<HouseLevel, FullLevel | 'shell'>;

/** Fittings nobody makes out from afar. */
const FAR_DROPPED: ReadonlySet<HouseSlot> = new Set(['metal', 'foliage', 'glow']);
/** A loose piece shorter than this share of the house is left out. */
const SHORTEST: Readonly<Record<LighterLevel, number>> = { middle: 0.012, far: 0.09 };
/** How much narrower a lighter house may get on either side, as a share of its size and in metres. */
const TOLERANCE = 0.05;
const TOLERANCE_METRES = 0.12;

function lengthOf(part: OpenPart, piece: readonly number[]): number {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const offset of piece) {
    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = part.indices[offset + corner] as number;
      for (let k = 0; k < 3; k += 1) {
        const value = part.positions[vertex * 3 + k] as number;
        if (value < (low[k] as number)) low[k] = value;
        if (value > (high[k] as number)) high[k] = value;
      }
    }
  }
  return Math.max(...low.map((value, k) => (high[k] as number) - value));
}

interface Piece {
  readonly triangles: readonly number[];
  readonly length: number;
}

/** Private to one generation request. No topology is retained by the mesh cache. */
export type PieceCache = Map<OpenPart, readonly Piece[]>;

function lighterPart(part: OpenPart, shortest: number, cache: PieceCache): OpenPart {
  // Preserve the outline and UVs of arched glass. Each level owns transferable buffers.
  if (part.relief || part.slot === 'recess') return { ...part, positions: part.positions.slice(), normals: part.normals.slice(),
    indices: part.indices.slice(), uvs: part.uvs && part.uvs.slice(), colors: part.colors && part.colors.slice() };
  let pieces = cache.get(part);
  if (!pieces) {
    pieces = loosePieces(part).map(triangles => ({ triangles, length: lengthOf(part, triangles) }));
    cache.set(part, pieces);
  }
  const writer = new PartWriter(part);
  for (const { triangles: piece, length } of pieces) {
    if (length < shortest) continue;
    if (!writeAsBox(part, piece, writer)) for (const offset of piece) writer.keep(offset);
  }
  return writer.finish();
}

/**
 * A house for the middle distance or beyond: blocks lose their bevels, and small loose pieces go.
 * Where the walls are the pieces, as on a castle, the outline would shrink, so there the stones stay.
 */
export function lighterHouse(parts: readonly OpenPart[], recipe: HouseRecipe, level: LighterLevel, cache: PieceCache = new Map()): readonly OpenPart[] {
  const whole = boundsOf(parts);
  const size = whole.max.map((value, k) => value - (whole.min[k] as number));
  const largest = Math.max(...size);
  const solidWalls = recipe.composition.primitives.length > 0 || recipe.archetype === 'house' || recipe.archetype === 'manor';
  const lighten = (share: number): OpenPart[] => parts
    .filter(({ slot }) => level === 'middle' || !FAR_DROPPED.has(slot))
    .map((part) => {
      const keep = part.slot === 'stone' && !solidWalls;
      return lighterPart(part, keep ? 0 : largest * share, cache);
    })
    .filter(({ indices }) => indices.length > 0);
  const lighter = lighten(SHORTEST[level]);
  if (lighter.length === 0) {
    const fallback = lighten(0);
    return fallback.length ? fallback : parts;
  }
  const left = boundsOf(lighter);
  const shrunk = [0, 2].some((k) => {
    const lost = Math.max((left.min[k] as number) - (whole.min[k] as number), (whole.max[k] as number) - (left.max[k] as number));
    return lost > Math.max(TOLERANCE_METRES, (size[k] as number) * TOLERANCE);
  });
  return shrunk && level === 'far' ? lighten(SHORTEST.middle) : lighter;
}
