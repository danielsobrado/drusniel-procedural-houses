import type { HousePart } from '../library/index';

type Triple = readonly [number, number, number];

/** Triangles of a part follow one another stone by stone, so a run of them lies close together. */
const RUN = 128;

/** The triangles of a part in runs, each with the box round it, so that a ray looks into few of them. */
export interface PartRuns {
  readonly part: HousePart;
  /** Six numbers a run: the low corner, then the high one. */
  readonly boxes: Float32Array;
}

export function runsOf(part: HousePart): PartRuns {
  const { positions, indices } = part;
  const boxes = new Float32Array(Math.ceil(indices.length / 3 / RUN) * 6);
  for (let run = 0; run * 6 < boxes.length; run += 1) {
    boxes.fill(Infinity, run * 6, run * 6 + 3);
    boxes.fill(-Infinity, run * 6 + 3, run * 6 + 6);
    const end = Math.min(indices.length, (run + 1) * RUN * 3);
    for (let i = run * RUN * 3; i < end; i += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = positions[(indices[i] as number) * 3 + axis] as number;
        if (value < (boxes[run * 6 + axis] as number)) boxes[run * 6 + axis] = value;
        if (value > (boxes[run * 6 + 3 + axis] as number)) boxes[run * 6 + 3 + axis] = value;
      }
    }
  }
  return { part, boxes };
}

/** How far along a ray it enters a box, or Infinity when it misses it or comes to it after `limit`. */
function entry(boxes: Float32Array, at: number, origin: Triple, inverse: Triple, limit: number): number {
  let [near, far] = [0, limit];
  for (let axis = 0; axis < 3; axis += 1) {
    const a = ((boxes[at + axis] as number) - (origin[axis] as number)) * (inverse[axis] as number);
    const b = ((boxes[at + 3 + axis] as number) - (origin[axis] as number)) * (inverse[axis] as number);
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  // A flat run has a box without thickness.
  return near <= far + 1e-4 ? near : Infinity;
}

/** The nearest front side that a ray meets, closer than `limit`. Infinity when there is none. */
export function rayDistance({ part: { positions, indices }, boxes }: PartRuns, origin: Triple, direction: Triple, limit = Infinity): number {
  const inverse: Triple = [1 / (direction[0] || 1e-12), 1 / (direction[1] || 1e-12), 1 / (direction[2] || 1e-12)];
  const [ox, oy, oz] = origin;
  const [dx, dy, dz] = direction;
  let nearest = limit;
  for (let run = 0; run * 6 < boxes.length; run += 1) {
    if (entry(boxes, run * 6, origin, inverse, nearest) === Infinity) continue;
    const end = Math.min(indices.length, (run + 1) * RUN * 3);
    for (let i = run * RUN * 3; i < end; i += 3) {
      const [a, b, c] = [(indices[i] as number) * 3, (indices[i + 1] as number) * 3, (indices[i + 2] as number) * 3];
      const [ax, ay, az] = [positions[a] as number, positions[a + 1] as number, positions[a + 2] as number];
      const [e1x, e1y, e1z] = [(positions[b] as number) - ax, (positions[b + 1] as number) - ay, (positions[b + 2] as number) - az];
      const [e2x, e2y, e2z] = [(positions[c] as number) - ax, (positions[c + 1] as number) - ay, (positions[c + 2] as number) - az];
      const [px, py, pz] = [dy * e2z - dz * e2y, dz * e2x - dx * e2z, dx * e2y - dy * e2x];
      const facing = e1x * px + e1y * py + e1z * pz;
      if (facing <= 1e-12) continue;
      const [tx, ty, tz] = [ox - ax, oy - ay, oz - az];
      const u = tx * px + ty * py + tz * pz;
      if (u < 0 || u > facing) continue;
      const [qx, qy, qz] = [ty * e1z - tz * e1y, tz * e1x - tx * e1z, tx * e1y - ty * e1x];
      const v = dx * qx + dy * qy + dz * qz;
      if (v < 0 || u + v > facing) continue;
      const distance = (e2x * qx + e2y * qy + e2z * qz) / facing;
      if (distance > 0 && distance < nearest) nearest = distance;
    }
  }
  return nearest < limit ? nearest : Infinity;
}
