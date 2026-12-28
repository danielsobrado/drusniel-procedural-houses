import type { BufferGeometry } from 'three/webgpu';
import type { HouseMesh, HousePart, HouseSlot } from '../HouseMesh';
import type { HouseRecipe } from '../HouseRecipe';
import type { PartStones } from '../walls/stones';
import data from './assembly.generated.json';
import { dressStones, knocks, planWays, posesAt, stillWays, type StonePose, type StoneWays } from './stoneMotion';

type Sweep = 'up' | 'round' | 'out';

/** How a people puts up a house; `config/assembly.yaml` says what each number is. */
export interface AssemblyWay {
  readonly after: Readonly<Record<string, number>>;
  readonly span: number;
  readonly sweep: Sweep;
  readonly from: number;
  readonly travel: number;
}

const WAYS = data.ways as unknown as Readonly<Record<string, AssemblyWay>>;

/** What stands higher than this grows from its foot, metres: a post, a panel of plaster, the slope of a roof. */
const TALL = 0.9;
/** How small a piece starts. */
const SMALL = 0.05;
/** Seconds by which two pieces of one place may differ. */
const CHANCE = 0.05;

export function assemblyWay({ archetype, context, composition }: HouseRecipe): AssemblyWay {
  const byRegion = (data.regions as Readonly<Record<string, string>>)[context?.region ?? ''];
  const byKind = composition.primitives.length > 0 ? undefined : (data.kinds as Readonly<Record<string, string>>)[archetype];
  return WAYS[byRegion ?? byKind ?? 'framed'] as AssemblyWay;
}

/** Whether this house stands as a bare frame before it has walls: it is of timber, or of stakes and poles. */
export function buildsWithFrame(recipe: HouseRecipe): boolean {
  const way = assemblyWay(recipe);
  return way === WAYS.framed || way === WAYS.rammed;
}

/** How late a piece comes among those of its material, 0 to 1. */
function turnOf(sweep: Sweep, [x, y, z]: readonly [number, number, number], { min, max }: HouseMesh['bounds']): number {
  const [middleX, middleZ] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  const height = Math.max(0, y) / Math.max(0.1, max[1]);
  if (sweep === 'up') return height;
  if (sweep === 'round') return (Math.atan2(z - middleZ, x - middleX) / Math.PI + 1) / 2 * 0.8 + height * 0.2;
  return Math.hypot(x - middleX, z - middleZ, y) / Math.hypot(max[0] - middleX, max[2] - middleZ, max[1]);
}

/** Sends every piece of a part to its place for the first time. */
export function assembling({ slot, stones }: { readonly slot: HouseSlot; readonly stones: PartStones }, way: AssemblyWay, bounds: HouseMesh['bounds'], chance: () => number): StoneWays {
  const { from, wait } = stillWays(stones);
  const pivots = stones.centres.slice();
  let end = 0;
  stones.heights.forEach((height, piece) => {
    const [x, y, z] = stones.centres.subarray(piece * 3, piece * 3 + 3) as unknown as [number, number, number];
    const tall = height > TALL;
    // A tall one stands on its foot, and is asked for its turn there.
    if (tall) pivots[piece * 3 + 1] = y - height / 2;
    from.set([0, tall ? 0 : way.from, 0, tall ? -SMALL : SMALL], piece * 4);
    wait[piece] = (way.after[slot] ?? 0) + Math.min(1, turnOf(way.sweep, [x, tall ? y - height / 2 : y, z], bounds)) * way.span + chance() * CHANCE;
    end = Math.max(end, (wait[piece] as number) + way.travel);
  });
  return { centres: pivots, from, wait, end, travel: way.travel };
}

interface MovingPart {
  readonly part: HousePart;
  readonly geometry: BufferGeometry;
  /** What the material reads the age from. */
  readonly object: { readonly userData: Record<string, unknown> };
}

/** Pieces that set out or came to rest, by what they are made of. */
export type HouseKnocks = Partial<Record<HouseSlot, number>>;

export interface HouseMotion {
  /** Seconds go by. */
  advance(seconds: number): { readonly knocks: HouseKnocks; readonly moving: boolean };
  readonly moving: boolean;
  /** Where every piece is seen now, for a house that takes this one's place. */
  poses(): ReadonlyMap<HouseSlot, readonly StonePose[]>;
}

/** Moves the pieces of a house: all to their places, or those of the one before to where they belong in this one. */
export function createHouseMotion(parts: readonly MovingPart[], recipe: HouseRecipe, bounds: HouseMesh['bounds'], before: HouseMotion | null, chance: () => number = Math.random): HouseMotion {
  const way = assemblyWay(recipe);
  const were = before?.poses();
  const sent = parts.map(({ part, geometry, object }) => {
    const { slot, stones = null } = part;
    const ways = stones && (were ? planWays(stones, were.get(slot) ?? [], chance) : assembling({ slot, stones }, way, bounds, chance));
    dressStones(geometry, stones, ways);
    if (ways) object.userData.stoneTravel = ways.travel;
    return { slot, stones, ways, object };
  });
  const end = Math.max(0, ...sent.map(({ ways }) => ways?.end ?? 0));
  let age = 0;
  const pose = (): void => { for (const { object } of sent) object.userData.stoneAge = age; };
  pose();
  return {
    get moving() {
      return age <= end;
    },
    advance(seconds) {
      if (age > end) return { knocks: {}, moving: false };
      const from = age;
      age += seconds;
      const heard: HouseKnocks = {};
      for (const { slot, ways } of sent) if (ways) heard[slot] = (heard[slot] ?? 0) + knocks(ways, from, age);
      pose();
      return { knocks: heard, moving: age <= end };
    },
    poses() {
      const all = new Map<HouseSlot, StonePose[]>();
      for (const { slot, stones, ways } of sent) {
        if (!stones || !ways) continue;
        // A tall piece hangs on its foot while it grows; others look for its middle.
        const seen = posesAt(ways, age).map((pose, piece) => ({ ...pose, y: pose.y + (stones.centres[piece * 3 + 1] as number) - (ways.centres[piece * 3 + 1] as number) }));
        all.set(slot, [...(all.get(slot) ?? []), ...seen]);
      }
      return all;
    }
  };
}
