import { lightIndex, type Point, type Surface } from '../../library/interior/lightIndex';

export interface Receiver {
  parts: readonly Surface[];
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const cache = new WeakMap<readonly Surface[], ReturnType<typeof lightIndex>>();
export function receivers(placements: readonly Receiver[]) {
  const tests = placements.map(({ parts, x, y, z, yaw }) => {
    let index = cache.get(parts);
    if (!index) {
      index = lightIndex(parts);
      cache.set(parts, index);
    }
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    const local = ([u, h, v]: Point): Point => [(u - x) * cos - (v - z) * sin, h - y, (u - x) * sin + (v - z) * cos];
    const { min, max } = index.bounds;
    const radius = Math.hypot(Math.max(Math.abs(min.x), Math.abs(max.x)), Math.max(Math.abs(min.z), Math.abs(max.z)));
    return (a: Point, b: Point) => {
      if (
        Math.min(a[0], b[0]) > x + radius ||
        Math.max(a[0], b[0]) < x - radius ||
        Math.min(a[2], b[2]) > z + radius ||
        Math.max(a[2], b[2]) < z - radius ||
        Math.min(a[1], b[1]) > y + max.y ||
        Math.max(a[1], b[1]) < y + min.y
      )
        return null;
      return index.firstHit(local(a), local(b));
    };
  });
  return (a: Point, b: Point, floor = false) => {
    let usable = true;
    let distance = Infinity;
    for (const test of tests) {
      const hit = test(a, b);
      if (hit && hit.distance < distance) {
        distance = hit.distance;
        usable = hit.slot !== 'roof' && hit.slot !== 'metal';
      }
    }
    return floor && !usable ? NaN : distance;
  };
}

export function surfaceBelow(test: ReturnType<typeof receivers>, x: number, z: number, top: number, ground: number) {
  const d = test([x, top, z], [x, ground, z], true);
  if (Number.isNaN(d)) return NaN;
  return Number.isFinite(d) ? top - d : ground;
}
