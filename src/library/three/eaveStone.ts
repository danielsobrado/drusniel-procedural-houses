import type { Vector4 } from 'three/webgpu';
import type { HouseMesh } from '../HouseMesh';

/** Metres round the end of an eave in which its last stone is looked for, and that stay wet there. */
const SEARCH = 1.2;
const WET = 0.7;

/** Metres under a roof's lowest edge at which its stones end and those of the wall begin. */
const UNDER = 0.3;

type Point = readonly [number, number, number];
type Parts = Pick<HouseMesh, 'parts'>['parts'];

/** The vertex of a kind of part that is nearest to a place. */
function nearest(parts: Parts, kind: string, [x, y, z]: Point): Point | null {
  let [best, away]: [Point | null, number] = [null, Infinity];
  for (const { slot, positions: p } of parts) {
    if (slot !== kind) continue;
    for (let i = 0; i < p.length; i += 3) {
      const here = Math.hypot((p[i] as number) - x, (p[i + 1] as number) - y, (p[i + 2] as number) - z);
      if (here < away) [best, away] = [[p[i] as number, p[i + 1] as number, p[i + 2] as number], here];
    }
  }
  return best;
}

/** The lowest stone round a corner of the eaves: the tiles sag over the ones above it. */
function lowestStone(parts: Parts, [x, y, z]: Point, least: number): Point | null {
  let best: Point | null = null;
  for (const { slot, positions: p } of parts) {
    if (slot !== 'stone') continue;
    for (let i = 0; i < p.length; i += 3) {
      const at: Point = [p[i] as number, p[i + 1] as number, p[i + 2] as number];
      if (at[1] >= least && at[1] < (best?.[1] ?? Infinity) - 1e-3 && Math.hypot(at[0] - x, at[1] - y, at[2] - z) < SEARCH) best = at;
    }
  }
  return best;
}

/**
 * Where a roof's water leaves it: the last stone at the low front corner of the eaves. It stays wet longest, so it is what
 * catches the sky after rain. `w` is its reach, 0 for a roof that ends in no stone.
 */
export function placeEaveStone({ parts }: Pick<HouseMesh, 'parts'>, into: Vector4): Vector4 {
  into.set(0, 0, 0, 0);
  let [x0, x1, low, front] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { slot, positions: p } of parts) {
    if (slot !== 'roof') continue;
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i] as number);
      x1 = Math.max(x1, p[i] as number);
      low = Math.min(low, p[i + 1] as number);
      front = Math.max(front, p[i + 2] as number);
    }
  }
  if (x0 > x1) return into;
  const ends = [x1, x0].flatMap((x) => {
    // Eaves are swept and worn, so a roof's own corner lies somewhat inside its bounds.
    const corner = nearest(parts, 'roof', [x, low, front]);
    const stone = corner && lowestStone(parts, corner, low - UNDER);
    return stone ? [stone] : [];
  });
  const [end] = ends;
  return end ? into.set(...end, WET) : into;
}
