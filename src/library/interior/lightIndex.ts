import { Box3, Ray, Vector3 } from 'three';
import type { OpenPart } from '../meshPieces';
import config from './roomTransport.generated.json';

export type Point = readonly [number, number, number];
export type Surface = Pick<OpenPart, 'positions' | 'indices' | 'slot'>;
const opaque = new Set(['wood', 'stone', 'mortar', 'roof', 'room', 'metal']);
const cell = config.cellM;
const key = (x: number, y: number, z: number) => (x * 65536 + y) * 65536 + z;

/** Local XYZ cells. Face numbers are index offsets in the owning part. */
export function lightIndex(parts: readonly Surface[], flames: readonly boolean[] = []) {
  const columns = new Map<number, number[]>();
  const bounds = new Box3();
  const owners: number[] = [],
    faces: number[] = [];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    hit = new Vector3();
  const ray = new Ray();
  const read = ({ positions, indices }: Surface, j: number) => {
    a.fromArray(positions, indices[j]! * 3);
    b.fromArray(positions, indices[j + 1]! * 3);
    c.fromArray(positions, indices[j + 2]! * 3);
  };
  parts.forEach((part, owner) => {
    if (!opaque.has(part.slot)) return;
    for (let j = 0; j < part.indices.length; j += 3) {
      if (part.slot === 'room' && flames[part.indices[j]!]) continue;
      read(part, j);
      bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      const id = owners.length;
      owners.push(owner);
      faces.push(j);
      for (let x = Math.floor(Math.min(a.x, b.x, c.x) / cell); x <= Math.floor(Math.max(a.x, b.x, c.x) / cell); x++) {
        for (let z = Math.floor(Math.min(a.z, b.z, c.z) / cell); z <= Math.floor(Math.max(a.z, b.z, c.z) / cell); z++) {
          for (let y = Math.floor(Math.min(a.y, b.y, c.y) / cell); y <= Math.floor(Math.max(a.y, b.y, c.y) / cell); y++) {
            const k = key(x, y, z);
            const ids = columns.get(k);
            if (ids) ids.push(id);
            else columns.set(k, [id]);
          }
        }
      }
    }
  });
  const visited = new Uint32Array(owners.length);
  let visit = 0;
  function firstHit(from: Point, to: Point) {
    ray.origin.fromArray(from);
    ray.direction.fromArray(to).sub(ray.origin);
    const length = ray.direction.length();
    if (!length || bounds.isEmpty()) return null;
    ray.direction.divideScalar(length);
    const epsilon = Math.min(config.epsilonM, length / 4);
    let distance = length - epsilon,
      face = -1;
    if (++visit === 0xffffffff) {
      visited.fill(0);
      visit = 1;
    }
    if (!bounds.containsPoint(ray.origin) && !ray.intersectBox(bounds, hit)) return null;
    const start = bounds.containsPoint(ray.origin) ? ray.origin : hit;
    if (start.distanceTo(ray.origin) > distance) return null;
    let x = Math.floor(start.x / cell),
      z = Math.floor(start.z / cell);
    let y = Math.floor(start.y / cell);
    const { x: dx, y: dy, z: dz } = ray.direction;
    let ty = dy ? ((y + Number(dy > 0)) * cell - from[1]) / dy : Infinity;
    let tx = dx ? ((x + Number(dx > 0)) * cell - from[0]) / dx : Infinity;
    let tz = dz ? ((z + Number(dz > 0)) * cell - from[2]) / dz : Infinity;
    const check = (i: number, k: number) => {
      const ids = columns.get(key(i, y, k));
      if (!ids) return;
      for (const id of ids) {
        if (visited[id] === visit) continue;
        visited[id] = visit;
        read(parts[owners[id]!]!, faces[id]!);
        if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
        const d = hit.distanceTo(ray.origin);
        if (d > epsilon && (d < distance || (d === distance && id < face))) {
          distance = d;
          face = id;
        }
      }
    };
    for (;;) {
      check(x, z);
      const next = Math.min(tx, ty, tz);
      if (!(next <= distance)) break;
      if (next === ty) {
        y += Math.sign(dy);
        ty += cell / Math.abs(dy);
        check(x, z);
      }
      if (tx === tz) {
        check(x + Math.sign(dx), z);
        check(x, z + Math.sign(dz));
      }
      if (next === tx) {
        x += Math.sign(dx);
        tx += cell / Math.abs(dx);
      }
      if (next === tz) {
        z += Math.sign(dz);
        tz += cell / Math.abs(dz);
      }
    }
    if (face < 0) return null;
    const owner = owners[face]!,
      offset = faces[face]!;
    return { owner, offset, distance, slot: parts[owner]!.slot, point: ray.at(distance, hit).toArray() as Point };
  }
  return { firstHit, bounds };
}
export type LightIndex = ReturnType<typeof lightIndex>;
