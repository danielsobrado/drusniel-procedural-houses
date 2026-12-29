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
  const triangles = new Float32Array(parts.reduce((size, part) => size + (opaque.has(part.slot) ? part.indices.length * 3 : 0), 0));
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
      a.toArray(triangles, id * 9);
      b.toArray(triangles, id * 9 + 3);
      c.toArray(triangles, id * 9 + 6);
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
  function firstHit(from: Point, to: Point, any = false) {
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
    const check = (i: number, h: number, k: number) => {
      const ids = columns.get(key(i, h, k));
      if (!ids) return;
      for (const id of ids) {
        if (visited[id] === visit) continue;
        visited[id] = visit;
        // Double-sided Möller–Trumbore, using a contiguous triangle stream.
        const j = id * 9;
        const ax = triangles[j]!, ay = triangles[j+1]!, az = triangles[j+2]!;
        const ux = triangles[j+3]!-ax, uy = triangles[j+4]!-ay, uz = triangles[j+5]!-az;
        const vx = triangles[j+6]!-ax, vy = triangles[j+7]!-ay, vz = triangles[j+8]!-az;
        const px = dy*vz-dz*vy, py = dz*vx-dx*vz, pz = dx*vy-dy*vx;
        const det = ux*px+uy*py+uz*pz;
        if (det === 0) continue;
        const sx = from[0]-ax, sy = from[1]-ay, sz = from[2]-az;
        const u = (sx*px+sy*py+sz*pz)/det;
        if (u < 0 || u > 1) continue;
        const qx = sy*uz-sz*uy, qy = sz*ux-sx*uz, qz = sx*uy-sy*ux;
        const v = (dx*qx+dy*qy+dz*qz)/det;
        if (v < 0 || u+v > 1) continue;
        const d = (vx*qx+vy*qy+vz*qz)/det;
        if (d > epsilon && (d < distance || (d === distance && id < face))) {
          distance = d;
          face = id;
          if (any) return;
        }
      }
    };
    for (;;) {
      check(x, y, z);
      if (any && face >= 0) break;
      const next = Math.min(tx, ty, tz);
      if (!(next <= distance)) break;
      const crossX = next === tx, crossY = next === ty, crossZ = next === tz;
      const nx = x + (crossX ? Math.sign(dx) : 0);
      const ny = y + (crossY ? Math.sign(dy) : 0);
      const nz = z + (crossZ ? Math.sign(dz) : 0);
      // A face touching an edge or corner can be indexed in any incident cell.
      if (crossX && (crossY || crossZ)) check(nx, y, z);
      if (crossY && (crossX || crossZ)) check(x, ny, z);
      if (crossZ && (crossX || crossY)) check(x, y, nz);
      if (crossX && crossY && crossZ) {
        check(nx, ny, z);
        check(nx, y, nz);
        check(x, ny, nz);
      }
      if (crossX) tx += cell / Math.abs(dx);
      if (crossY) ty += cell / Math.abs(dy);
      if (crossZ) tz += cell / Math.abs(dz);
      x = nx;
      y = ny;
      z = nz;
    }
    if (face < 0) return null;
    const owner = owners[face]!,
      offset = faces[face]!;
    return { owner, offset, distance, slot: parts[owner]!.slot, point: ray.at(distance, hit).toArray() as Point };
  }
  return { firstHit, bounds, blocked: (from: Point, to: Point) => firstHit(from, to, true) !== null };
}
export type LightIndex = ReturnType<typeof lightIndex>;
