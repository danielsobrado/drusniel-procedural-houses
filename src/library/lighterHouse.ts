import { writeAsBox } from './boxPieces';
import type { HouseLevel, HouseSlot } from './HouseMesh';
import type { HouseRecipe } from './HouseRecipe';
import { PartWriter, boundsOf, loosePieces, type OpenPart } from './meshPieces';

/** Fittings nobody makes out from afar. */
const FAR_DROPPED: ReadonlySet<HouseSlot> = new Set(['metal', 'foliage', 'glow']);
/** A loose piece shorter than this share of the house is left out. */
const SHORTEST: Readonly<Record<Exclude<HouseLevel, 'near'>, number>> = { middle: 0.012, far: 0.09 };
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

function lighterPart(part: OpenPart, shortest: number): OpenPart {
  const writer = new PartWriter(part);
  for (const piece of loosePieces(part)) {
    if (lengthOf(part, piece) < shortest) continue;
    if (!writeAsBox(part, piece, writer)) for (const offset of piece) writer.keep(offset);
  }
  return writer.finish();
}

/**
 * A house for the middle distance or beyond: blocks lose their bevels, and small loose pieces go.
 * Where the walls are the pieces, as on a castle, the outline would shrink, so there the stones stay.
 */
export function lighterHouse(parts: readonly OpenPart[], recipe: HouseRecipe, level: Exclude<HouseLevel, 'near'>): readonly OpenPart[] {
  const whole = boundsOf(parts);
  const size = whole.max.map((value, k) => value - (whole.min[k] as number));
  const largest = Math.max(...size);
  const solidWalls = recipe.composition.primitives.length > 0 || recipe.archetype === 'house' || recipe.archetype === 'manor';
  const lighten = (share: number): OpenPart[] => parts
    .filter(({ slot }) => level === 'middle' || !FAR_DROPPED.has(slot))
    .map((part) => lighterPart(part, part.slot === 'stone' && !solidWalls ? 0 : largest * share))
    .filter(({ indices }) => indices.length > 0);
  const lighter = lighten(SHORTEST[level]);
  if (lighter.length === 0) return lighten(0).length > 0 ? lighten(0) : parts;
  const left = boundsOf(lighter);
  const shrunk = [0, 2].some((k) => {
    const lost = Math.max((left.min[k] as number) - (whole.min[k] as number), (whole.max[k] as number) - (left.max[k] as number));
    return lost > Math.max(TOLERANCE_METRES, (size[k] as number) * TOLERANCE);
  });
  return shrunk ? lighten(SHORTEST.middle) : lighter;
}
