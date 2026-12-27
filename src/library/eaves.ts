import type { OpenPart } from './meshPieces';
import { SOLID } from './solidSlots';

/** Metres between two samples of the roofs, seen from above. */
const STEP = 0.08;
/** Roofs start this high, and end over a drop at least this deep. */
const LOWEST = 1.6;
const DROP = 0.9;
/** How far up the slope is looked, in metres, and how much it has to rise and may rise there. */
const LOOK = 0.45;
const RISE = [0.07, 1.4] as const;
const WAYS = 16;
/** An edge is level: enough neighbours this near lie within so much of its height. The sloping edge of a gable is none. */
const NEAR = 3;
const LEVEL = 0.07;
const FEWEST = 3;
/** Metres round and below the mouth of a chimney where nothing freezes. */
const WARM = [0.9, 1.5] as const;

/** Finds the low edges of all roofs of a house: x, y, z of places a hand's breadth apart. `chimneys` are the mouths of its flues: x, z and height. */
export function findEaves(parts: readonly OpenPart[], chimneys: readonly (readonly [number, number, number])[] = []): Float32Array {
  const [x0, z0, x1, z1] = reachOf(parts);
  if (x0 > x1) return new Float32Array();
  const margin = Math.ceil(LOOK / STEP) + 1;
  const columns = Math.ceil((x1 - x0) / STEP) + 1 + margin * 2;
  const rows = Math.ceil((z1 - z0) / STEP) + 1 + margin * 2;
  const [left, back] = [x0 - margin * STEP, z0 - margin * STEP];
  const tops = new Float32Array(columns * rows).fill(-Infinity);
  for (const part of parts) if (SOLID.has(part.slot)) layOver(tops, part, left, back, columns, rows);

  const edge = new Map<number, number>();
  const ways = Array.from({ length: WAYS }, (_, k) => [Math.cos((k / WAYS) * Math.PI * 2), Math.sin((k / WAYS) * Math.PI * 2)] as const);
  const topAt = (column: number, row: number, [c, r]: readonly [number, number], metres: number): number =>
    tops[(row + Math.round((r * metres) / STEP)) * columns + column + Math.round((c * metres) / STEP)] as number;
  for (let row = margin; row < rows - margin; row += 1) {
    for (let column = margin; column < columns - margin; column += 1) {
      const top = tops[row * columns + column] as number;
      if (top < LOWEST) continue;
      // Few places lie at an edge at all, and only those are worth looking round.
      const here = row * columns + column;
      if ([1, -1, columns, -columns].every((by) => (tops[here + by] as number) > top - DROP)) continue;
      let [steepest, up]: [number, readonly [number, number] | null] = [RISE[0], null];
      for (const way of ways) {
        const rise = topAt(column, row, way, LOOK) - top;
        if (rise > steepest && rise < RISE[1]) [steepest, up] = [rise, way];
      }
      if (up && topAt(column, row, [-up[0], -up[1]], STEP * 1.5) < top - DROP) edge.set(here, top);
    }
  }
  const places: number[] = [];
  for (const [cell, top] of edge) {
    let level = 0;
    for (let r = -NEAR; r <= NEAR; r += 1) {
      for (let c = -NEAR; c <= NEAR; c += 1) {
        const other = edge.get(cell + r * columns + c);
        if ((r !== 0 || c !== 0) && other !== undefined && Math.abs(other - top) < LEVEL) level += 1;
      }
    }
    if (level < FEWEST) continue;
    const [x, z] = [left + (cell % columns) * STEP, back + Math.floor(cell / columns) * STEP];
    if (!chimneys.some(([cx, cz, mouth]) => Math.hypot(cx - x, cz - z) < WARM[0] && top > mouth - WARM[1])) places.push(x, top, z);
  }
  return new Float32Array(places);
}

function reachOf(parts: readonly OpenPart[]): [number, number, number, number] {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { slot, positions: p } of parts) {
    if (!SOLID.has(slot)) continue;
    for (let i = 0; i < p.length; i += 3) {
      if ((p[i + 1] as number) < LOWEST) continue;
      const [x, z] = [p[i] as number, p[i + 2] as number];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  }
  return [x0, z0, x1, z1];
}

/** Keeps the highest surface over each sample. */
function layOver(tops: Float32Array, { positions: p, indices }: OpenPart, left: number, back: number, columns: number, rows: number): void {
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [(indices[i] as number) * 3, (indices[i + 1] as number) * 3, (indices[i + 2] as number) * 3];
    const [ay, by, cy] = [p[a + 1] as number, p[b + 1] as number, p[c + 1] as number];
    if (Math.max(ay, by, cy) < LOWEST) continue;
    const [ax, az] = [((p[a] as number) - left) / STEP, ((p[a + 2] as number) - back) / STEP];
    const [bx, bz] = [((p[b] as number) - left) / STEP, ((p[b + 2] as number) - back) / STEP];
    const [cx, cz] = [((p[c] as number) - left) / STEP, ((p[c + 2] as number) - back) / STEP];
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const [fromRow, toRow] = [Math.max(0, Math.ceil(Math.min(az, bz, cz))), Math.min(rows - 1, Math.floor(Math.max(az, bz, cz)))];
    const [from, to] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx))), Math.min(columns - 1, Math.floor(Math.max(ax, bx, cx)))];
    for (let row = fromRow; row <= toRow; row += 1) {
      for (let column = from; column <= to; column += 1) {
        const u = ((column - ax) * (cz - az) - (row - az) * (cx - ax)) / area;
        const v = ((bx - ax) * (row - az) - (bz - az) * (column - ax)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const y = ay + (by - ay) * u + (cy - ay) * v;
        if (y > (tops[row * columns + column] as number)) tops[row * columns + column] = y;
      }
    }
  }
}
