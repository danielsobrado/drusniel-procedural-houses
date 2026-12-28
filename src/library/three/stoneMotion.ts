import { BufferAttribute, type BufferGeometry } from 'three/webgpu';
import { STONE_FROM_ATTRIBUTE, STONE_PIVOT_ATTRIBUTE, STONE_TRAVEL, stoneWay } from '../../kernel/construction/render/stoneMotion.js';
import type { PartStones } from '../walls/stones';

/** Metres within which a stone is taken to be the one that lay there before. */
const REACH = 0.6;
/** Nearer than this it has not moved. */
const STILL = 0.004;
/** A stone in the place of another comes this share of the way between them, and starts as large as this. */
const [SHARE, NEARLY] = [0.4, 0.93];
/** A new stone comes from a little above, and starts as small as this. */
const [ABOVE, SMALL] = [0.22, 0.05];
/** Seconds: the longest a new stone waits, for each metre above the ground, and by chance. */
const [WAIT, PER_METRE, CHANCE] = [0.34, 0.09, 0.08];

/** Where a stone is seen at some moment, and how long it still waits. */
export interface StonePose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly wait: number;
}

/** The way of every stone in one piece of a wall. */
export interface StoneWays {
  readonly centres: Float32Array;
  /** Four numbers a stone: from where, beside its place, and how large it is there. Below 0 only its height grows, from its centre up. */
  readonly from: Float32Array;
  /** Seconds before it sets out. Below 0 for one that lies still. */
  readonly wait: Float32Array;
  /** Seconds after which all lie still. */
  readonly end: number;
  /** Seconds one stone is on its way. */
  readonly travel: number;
}

/** Stones that never moved. */
export function stillWays({ centres }: Pick<PartStones, 'centres'>): StoneWays {
  const count = centres.length / 3;
  return { centres, from: new Float32Array(count * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), wait: new Float32Array(count).fill(-1), end: 0, travel: STONE_TRAVEL };
}

export function posesAt({ centres, from, wait, travel }: StoneWays, age: number): StonePose[] {
  return Array.from(wait, (before, stone) => {
    const away = before < 0 ? 0 : 1 - stoneWay((age - before) / travel);
    const at = (axis: number): number => (centres[stone * 3 + axis] as number) + (from[stone * 4 + axis] as number) * away;
    return { x: at(0), y: at(1), z: at(2), scale: 1 - (1 - Math.abs(from[stone * 4 + 3] as number)) * away, wait: Math.max(0, before - age) };
  });
}

const cell = (value: number): number => Math.floor(value / REACH);

/** Sends stones from where they are seen to where they belong now. What finds none to come from is new. */
export function planWays({ centres }: Pick<PartStones, 'centres'>, before: readonly StonePose[], chance: () => number): StoneWays {
  const near = new Map<string, StonePose[]>();
  for (const pose of before) {
    const key = `${cell(pose.x)},${cell(pose.y)},${cell(pose.z)}`;
    const others = near.get(key);
    if (others) others.push(pose);
    else near.set(key, [pose]);
  }
  const count = centres.length / 3;
  const { from, wait } = stillWays({ centres });
  let end = 0;
  const pairs: { readonly stone: number; readonly pose: StonePose; readonly far: number }[] = [];
  for (let stone = 0; stone < count; stone += 1) {
    const [x, y, z] = centres.subarray(stone * 3, stone * 3 + 3) as unknown as [number, number, number];
    for (let i = -1; i < 2; i += 1) for (let j = -1; j < 2; j += 1) for (let k = -1; k < 2; k += 1) {
      for (const pose of near.get(`${cell(x) + i},${cell(y) + j},${cell(z) + k}`) ?? []) {
        const far = Math.hypot(pose.x - x, pose.y - y, pose.z - z);
        if (far < REACH) pairs.push({ stone, pose, far });
      }
    }
  }
  // The nearest find each other first, and nobody is taken twice.
  const taken = new Set<StonePose>();
  const placed = new Uint8Array(count);
  pairs.sort((a, b) => a.far - b.far);
  for (const { stone, pose, far } of pairs) {
    if (placed[stone] || taken.has(pose)) continue;
    placed[stone] = 1;
    taken.add(pose);
    if (far < STILL && pose.scale > 0.99) continue;
    from.set([pose.x - (centres[stone * 3] as number), pose.y - (centres[stone * 3 + 1] as number), pose.z - (centres[stone * 3 + 2] as number), pose.scale], stone * 4);
    wait[stone] = pose.wait;
  }
  // Courses that are laid anew have other stones in the same place. The wall must not open there: they come from the ones that lay nearest, nearly whole.
  const nearest = new Map<number, (typeof pairs)[number]>();
  for (const pair of pairs) if (!placed[pair.stone] && !nearest.has(pair.stone)) nearest.set(pair.stone, pair);
  for (const [stone, { pose }] of nearest) {
    placed[stone] = 1;
    const part = (value: number, axis: number): number => (value - (centres[stone * 3 + axis] as number)) * SHARE;
    from.set([part(pose.x, 0), part(pose.y, 1), part(pose.z, 2), Math.min(NEARLY, pose.scale)], stone * 4);
    wait[stone] = pose.wait;
  }
  let ground = Infinity;
  for (let stone = 0; stone < count; stone += 1) if (!placed[stone]) ground = Math.min(ground, centres[stone * 3 + 1] as number);
  for (let stone = 0; stone < count; stone += 1) {
    if (!placed[stone]) {
      from.set([0, ABOVE, 0, SMALL], stone * 4);
      // The lowest course first, as a mason would.
      wait[stone] = Math.min(WAIT, ((centres[stone * 3 + 1] as number) - ground) * PER_METRE) + chance() * CHANCE;
    }
    if ((wait[stone] as number) >= 0) end = Math.max(end, (wait[stone] as number) + STONE_TRAVEL);
  }
  return { centres, from, wait, end, travel: STONE_TRAVEL };
}

/** Metres a stone has to go for its setting out to be heard. */
const HEARD = 0.02;

/** How many knock between two ages: when they are pushed off their place, and when they come to rest. A stone that is pulled on and on never rests. */
export function knocks({ wait, from, travel }: StoneWays, before: number, now: number): number {
  let count = 0;
  wait.forEach((start, stone) => {
    if (start < 0) return;
    const pushed = (from[stone * 4 + 3] as number) < 0.9 || Math.hypot(from[stone * 4] as number, from[stone * 4 + 1] as number, from[stone * 4 + 2] as number) > HEARD;
    if (pushed && start >= before && start < now) count += 1;
    if (start + travel > before && start + travel <= now) count += 1;
  });
  return count;
}

/** Writes the ways where the material reads them. Every wall needs them, moving or not. */
export function dressStones(geometry: BufferGeometry, stones: PartStones | null, ways: StoneWays | null): void {
  const count = geometry.getAttribute('position').count;
  // Whole floats: three.js 0.187 turns half floats into integers on their way to the graphics card.
  const pivots = new Float32Array(count * 4);
  const froms = new Float32Array(count * 4);
  for (let vertex = 0; vertex < count; vertex += 1) {
    const at = vertex * 4;
    if (!stones || !ways) {
      pivots[at + 3] = -1;
      froms[at + 3] = 1;
      continue;
    }
    const stone = stones.of[vertex] as number;
    pivots.set(ways.centres.subarray(stone * 3, stone * 3 + 3), at);
    pivots[at + 3] = ways.wait[stone] as number;
    froms.set(ways.from.subarray(stone * 4, stone * 4 + 4), at);
  }
  geometry.setAttribute(STONE_PIVOT_ATTRIBUTE, new BufferAttribute(pivots, 4));
  geometry.setAttribute(STONE_FROM_ATTRIBUTE, new BufferAttribute(froms, 4));
}
