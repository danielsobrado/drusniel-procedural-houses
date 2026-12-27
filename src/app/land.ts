import { distanceToLine, seededRandom, type Footprint, type Placement, type VillagePlan } from './villageLayout';

/** The shape of the ground. Everything that stands on it asks here. */
export interface Land {
  /** Metres above the plaza. */
  at(x: number, z: number): number;
  /** The same as a grid, for drawing: lines both ways and a height at each crossing, row by row. Null where the ground is flat. */
  readonly grid: { readonly lines: Float32Array; readonly heights: Float32Array } | null;
}

export const FLAT_LAND: Land = { at: () => 0, grid: null };

/** Something that needs level ground under it. */
export interface Pad {
  readonly footprint: Footprint;
  readonly placement: Placement;
}

export interface LandOrder {
  readonly plan: VillagePlan;
  readonly houses: readonly Pad[];
  readonly props: readonly Pad[];
  /** 0 is flat, 1 as hilly as a village can be. */
  readonly hills: number;
  readonly seed: number;
}

/** Metres between grid lines where the village stands, and how much wider each square is than the last beyond it. */
const FINE = 0.75;
const WIDER = 1.22;
const EDGE = 420;
/** Metres the land climbs for each metre, on the whole. */
const SLOPE = 0.075;
/** Metres from the plaza within which the ground takes its own shape. */
const EASE = 16;
/** Level ground kept round a house, which its foot is joined to, and metres of bank beyond it. */
const APRON = 0.55;
const BANK = 4.6;
const PROP_BANK = 1.1;

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Waves of random height between -1 and 1 that never have a corner. */
function waves(seed: number): (x: number, z: number) => number {
  const random = seededRandom(seed);
  const size = 64;
  const values = Float32Array.from({ length: size * size }, () => random() * 2 - 1);
  const value = (column: number, row: number): number => values[(((row % size) + size) % size) * size + (((column % size) + size) % size)] as number;
  return (x, z) => {
    const [column, row] = [Math.floor(x), Math.floor(z)];
    const [u, v] = [smooth(0, 1, x - column), smooth(0, 1, z - row)];
    const near = value(column, row) * (1 - u) + value(column + 1, row) * u;
    const far = value(column, row + 1) * (1 - u) + value(column + 1, row + 1) * u;
    return near * (1 - v) + far * v;
  };
}

/** The land before anybody built on it: a slope with swells in it, level at the plaza, and hills round the village. */
function openLand({ plan: { plaza, radius }, hills, seed }: LandOrder): (x: number, z: number) => number {
  const random = seededRandom(seed * 41 + 13);
  const wave = waves(seed * 29 + 3);
  const [ox, oz] = [random() * 60, random() * 60];
  const bearing = random() * Math.PI * 2;
  const [sx, sz] = [Math.sin(bearing), Math.cos(bearing)];
  // Far away the slope would lift the land out of the picture, so it levels off.
  const reach = radius * 1.4;
  const run = (x: number, z: number): number => reach * Math.tanh((x * sx + z * sz) / reach) * SLOPE;
  return (x, z) => {
    const away = Math.hypot(x, z);
    const swell = wave(x / 34 + ox, z / 34 + oz) * 1.9 + wave(x / 13 + oz, z / 13 + ox) * 0.42 + wave(x / 4.5 + ox, z / 4.5 + oz) * 0.09;
    const own = (run(x, z) + swell) * hills;
    const beyond = smooth(radius + 4, radius + 90, away) * smooth(EDGE - 10, EDGE * 0.6, away);
    const high = (wave(x / 75 + oz, z / 75 + ox) + 0.75) * 9 * hills;
    return own * smooth(plaza, plaza + EASE, away) * smooth(EDGE - 10, EDGE * 0.6, away) + high * beyond;
  };
}

interface Level { readonly height: number; readonly apron: number; readonly bank: number; readonly reach: number; readonly x: number; readonly z: number; away(x: number, z: number): number }

function levelOf({ footprint: { min, max }, placement: { x, z, yaw } }: Pad, height: number, apron: number, bank: number): Level {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const reach = Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[1], max[1])) + apron + bank;
  return {
    height, apron, bank, reach, x, z,
    away(px, pz) {
      const [u, v] = [(px - x) * cos - (pz - z) * sin, (px - x) * sin + (pz - z) * cos];
      return Math.hypot(Math.max(min[0] - u, 0, u - max[0]), Math.max(min[1] - v, 0, v - max[1]));
    }
  };
}

/** Grid lines: close together over the village, wider and wider out to the edge of the world. */
function gridLines(core: number): Float32Array {
  const half = [0];
  while ((half[half.length - 1] as number) < EDGE) {
    const last = half[half.length - 1] as number;
    const step = last < core ? FINE : (last - (half[half.length - 2] as number)) * WIDER;
    half.push(Math.min(EDGE, last + step));
  }
  return Float32Array.from([...half.slice(1).reverse().map((at) => -at), ...half]);
}

/** Uneven ground for a village: every house on a level place of its own, as high as the street before its door. */
export function shapeLand(order: LandOrder): Land {
  const { plan: { streets, plaza, radius }, houses, props, hills } = order;
  if (hills <= 0) return FLAT_LAND;
  const open = openLand(order);
  const toStreet = (x: number, z: number): number => Math.min(...streets.map(({ points, width }) => distanceToLine(points, x, z) / width));
  const levels = [
    ...houses.map((pad) => {
      const { footprint: { min, max }, placement: { x, z, yaw } } = pad;
      const [across, ahead] = [(min[0] + max[0]) / 2, max[1] + 1.5];
      return levelOf(pad, open(x + across * Math.cos(yaw) + ahead * Math.sin(yaw), z - across * Math.sin(yaw) + ahead * Math.cos(yaw)), APRON, BANK);
    }),
    ...props.map((pad) => levelOf(pad, open(pad.placement.x, pad.placement.z), 0.1, PROP_BANK))
  ];
  const built = (x: number, z: number): number => {
    const own = open(x, z);
    let [sum, weights, share] = [0, 0, 0];
    for (const level of levels) {
      if (Math.abs(level.x - x) > level.reach || Math.abs(level.z - z) > level.reach) continue;
      const away = level.away(x, z);
      const wide = level.apron + level.bank;
      if (away >= wide) continue;
      // Between two houses that stand close, each keeps the ground under its own walls.
      const weight = ((wide - away) / (wide * (away + 0.01))) ** 2;
      sum += level.height * weight;
      weights += weight;
      share = Math.max(share, 1 - smooth(level.apron, wide, away));
    }
    if (share === 0) return own;
    // A street runs on evenly, whoever builds beside it.
    const kept = share * smooth(0.28, 0.5, toStreet(x, z)) * smooth(plaza * 0.3, plaza * 0.5, Math.hypot(x, z));
    return own + (sum / weights - own) * kept;
  };
  const lines = gridLines(radius + 14);
  const across = lines.length;
  const heights = new Float32Array(across * across);
  for (let row = 0; row < across; row += 1) for (let column = 0; column < across; column += 1) heights[row * across + column] = built(lines[column] as number, lines[row] as number);
  return { grid: { lines, heights }, at: readGrid(lines, heights) };
}

/** Heights as they are drawn: on the two triangles of a square, so that nothing floats over the picture of the ground. */
function readGrid(lines: Float32Array, heights: Float32Array): Land['at'] {
  const across = lines.length;
  const find = (at: number): number => {
    let [low, high] = [0, across - 2];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((lines[middle] as number) <= at) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  const within = (at: number): number => Math.min(EDGE, Math.max(-EDGE, at));
  return (x, z) => {
    const [column, row] = [find(within(x)), find(within(z))];
    const u = (within(x) - (lines[column] as number)) / ((lines[column + 1] as number) - (lines[column] as number));
    const v = (within(z) - (lines[row] as number)) / ((lines[row + 1] as number) - (lines[row] as number));
    const corner = row * across + column;
    const [a, b, c, d] = [heights[corner], heights[corner + 1], heights[corner + across], heights[corner + across + 1]] as [number, number, number, number];
    // The square is cut from its right front to its left back corner.
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}
