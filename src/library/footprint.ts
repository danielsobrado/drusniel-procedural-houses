import type { HouseBounds, HousePart } from './HouseMesh';

/** What stands on the ground, seen from above: how far every place near it is from its foot. */
export interface Footprint {
  readonly x0: number;
  readonly z0: number;
  /** Metres between two samples. */
  readonly step: number;
  readonly columns: number;
  readonly rows: number;
  /** Metres to the foot, row by row; 0 on and in it. */
  readonly distances: Float32Array;
  /** The same for any place. Far away it is Infinity. */
  at(x: number, z: number): number;
}

export interface FootprintOptions {
  readonly step?: number;
  /** How far round the foot distances are known, in metres. */
  readonly margin?: number;
  /** Whether what is shut in counts as covered: a house's rooms do, the ground inside a ring of wall need not. */
  readonly rooms?: boolean;
}

/** Heights at which something is cut to find where it meets the ground. */
const CUTS = [0.03, 0.12, 0.25] as const;
/** Things lower than this lie on the ground as a whole: steps, thresholds, paving. */
const LOW = 0.3;

type Solid = Pick<HousePart, 'positions' | 'indices' | 'slot'>;

/** Finds the foot of a house or a wall. What is shut in by walls counts as covered, unless told otherwise. */
export function createFootprint({ parts, bounds }: { readonly parts: readonly Solid[]; readonly bounds: HouseBounds }, { step = 0.1, margin = 2, rooms = true }: FootprintOptions = {}): Footprint {
  const [x0, z0] = [bounds.min[0] - margin, bounds.min[2] - margin];
  const columns = Math.ceil((bounds.max[0] + margin - x0) / step) + 1;
  const rows = Math.ceil((bounds.max[2] + margin - z0) / step) + 1;
  const covered = new Uint8Array(columns * rows);
  const mark = (x: number, z: number): void => {
    covered[Math.round((z - z0) / step) * columns + Math.round((x - x0) / step)] = 1;
  };
  const line = (ax: number, az: number, bx: number, bz: number): void => {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (step * 0.7)) || 1;
    for (let i = 0; i <= steps; i += 1) mark(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps);
  };
  for (const { positions: p, indices, slot } of parts) {
    if (slot === 'foliage' || slot === 'glow') continue;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [(indices[i] as number) * 3, (indices[i + 1] as number) * 3, (indices[i + 2] as number) * 3];
      const heights = [p[a + 1], p[b + 1], p[c + 1]] as [number, number, number];
      const [low, high] = [Math.min(...heights), Math.max(...heights)];
      if (low > CUTS[2] || high < 0) continue;
      const corner = (at: number): [number, number, number] => [p[at] as number, p[at + 1] as number, p[at + 2] as number];
      if (high < LOW) fill(corner(a), corner(b), corner(c), step, line);
      else for (const height of CUTS) cross([corner(a), corner(b), corner(c)], height, line);
    }
  }
  if (rooms) closeRooms(covered, columns, rows);
  const distances = spread(covered, columns, rows, step);
  return {
    x0, z0, step, columns, rows, distances,
    at(x, z) {
      const [u, v] = [(x - x0) / step, (z - z0) / step];
      const [column, row] = [Math.floor(u), Math.floor(v)];
      if (column < 0 || row < 0 || column >= columns - 1 || row >= rows - 1) return Infinity;
      const [s, t] = [u - column, v - row];
      const d = (c: number, r: number): number => distances[(row + r) * columns + column + c] as number;
      return (d(0, 0) * (1 - s) + d(1, 0) * s) * (1 - t) + (d(0, 1) * (1 - s) + d(1, 1) * s) * t;
    }
  };
}

type Corner = readonly [number, number, number];
type Line = (ax: number, az: number, bx: number, bz: number) => void;

function fill(a: Corner, b: Corner, c: Corner, step: number, line: Line): void {
  const strips = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(c[0] - a[0], c[2] - a[2])) / step) || 1;
  for (let i = 0; i <= strips; i += 1) {
    const t = i / strips;
    line(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, a[0] + (c[0] - a[0]) * t, a[2] + (c[2] - a[2]) * t);
  }
}

function cross(corners: readonly [Corner, Corner, Corner], height: number, line: Line): void {
  const found: [number, number][] = [];
  for (let k = 0; k < 3; k += 1) {
    const [a, b] = [corners[k] as Corner, corners[(k + 1) % 3] as Corner];
    if (a[1] >= height === b[1] >= height) continue;
    const t = (height - a[1]) / (b[1] - a[1]);
    found.push([a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  if (found.length === 2) line(...(found[0] as [number, number]), ...(found[1] as [number, number]));
}

/** Covers what cannot be reached from the edge. */
function closeRooms(covered: Uint8Array, columns: number, rows: number): void {
  const open = new Uint8Array(covered.length);
  const queue = [0];
  open[0] = 1;
  while (queue.length > 0) {
    const cell = queue.pop() as number;
    const column = cell % columns;
    for (const next of [column > 0 ? cell - 1 : -1, column < columns - 1 ? cell + 1 : -1, cell - columns, cell + columns < columns * rows ? cell + columns : -1]) {
      if (next < 0 || open[next] || covered[next]) continue;
      open[next] = 1;
      queue.push(next);
    }
  }
  for (let cell = 0; cell < covered.length; cell += 1) if (!open[cell]) covered[cell] = 1;
}

/** Distances to the nearest covered sample, in two sweeps. */
function spread(covered: Uint8Array, columns: number, rows: number, step: number): Float32Array {
  const distances = Float32Array.from(covered, (value) => (value ? 0 : 1e6));
  const [side, corner] = [step, step * Math.SQRT2];
  const sweep = (from: number, to: number, by: 1 | -1): void => {
    for (let row = from; row !== to; row += by) {
      for (let k = 0; k < columns; k += 1) {
        const column = by === 1 ? k : columns - 1 - k;
        const at = row * columns + column;
        const near = (c: number, r: number, far: number): number =>
          (column + c >= 0 && column + c < columns && row + r >= 0 && row + r < rows ? (distances[at + r * columns + c] as number) + far : Infinity);
        distances[at] = Math.min(distances[at] as number, near(-by, 0, side), near(0, -by, side), near(-1, -by, corner), near(1, -by, corner));
      }
    }
  };
  sweep(0, rows, 1);
  sweep(rows - 1, -1, -1);
  return distances;
}
