import * as THREE from 'three/webgpu';

/** Corners nearer than this are one, metres. */
const SAME = 0.01;
/** Room for corners up to 100 m from the middle, in one number. */
const [HALF, SPAN] = [10_000, 20_000];
/** Faces that meet flatter than this have no beam between them: the cosine of the angle. */
const FLAT = 0.94;
/** Shorter ones are left out, metres. */
const SHORTEST = 0.25;
const THICK = 0.13;

const UP = new THREE.Vector3(0, 1, 0);

/**
 * One beam for every edge and corner of a sketch, as places for a box one metre large. `positions` are triangles, nine numbers each,
 * some of them seen from both sides. It runs on every frame of a pull, so it counts in numbers and makes few objects.
 */
export function frameOf(positions: Float32Array): THREE.Matrix4[] {
  const corners = new Map<number, number>();
  /** Where each corner is first met. */
  const places: number[] = [];
  const step = (value: number): number => Math.round(value / SAME) + HALF;
  const cornerAt = (at: number): number => {
    const key = (step(positions[at] as number) * SPAN + step(positions[at + 1] as number)) * SPAN + step(positions[at + 2] as number);
    let corner = corners.get(key);
    if (corner === undefined) {
      corner = places.length;
      corners.set(key, corner);
      places.push(at);
    }
    return corner;
  };
  const most = positions.length / 3 + 1;
  const faces = new Set<number>();
  /** By both corners: the first face's normal, and whether an edge is seen there. A lone face has one. */
  const edges = new Map<number, { readonly a: number; readonly b: number; readonly x: number; readonly y: number; readonly z: number; sharp: boolean; count: number }>();
  for (let i = 0; i < positions.length; i += 9) {
    const [a, b, c] = [cornerAt(i), cornerAt(i + 3), cornerAt(i + 6)];
    if (a === b || b === c || a === c) continue;
    // The back of a face adds nothing to its front.
    const [low, high] = [Math.min(a, b, c), Math.max(a, b, c)];
    const face = (low * most + (a + b + c - low - high)) * most + high;
    if (faces.has(face)) continue;
    faces.add(face);
    const at = (index: number): number => positions[i + index] as number;
    const [ux, uy, uz, vx, vy, vz] = [at(3) - at(0), at(4) - at(1), at(5) - at(2), at(6) - at(0), at(7) - at(1), at(8) - at(2)];
    let [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const size = Math.hypot(x, y, z);
    if (size < 1e-6) continue;
    x /= size;
    y /= size;
    z /= size;
    for (let side = 0; side < 3; side += 1) {
      const from = side === 0 ? a : side === 1 ? b : c;
      const to = side === 0 ? b : side === 1 ? c : a;
      const key = Math.min(from, to) * most + Math.max(from, to);
      const edge = edges.get(key);
      if (!edge) edges.set(key, { a: from, b: to, x, y, z, sharp: false, count: 1 });
      else {
        edge.count += 1;
        edge.sharp ||= Math.abs(edge.x * x + edge.y * y + edge.z * z) <= FLAT;
      }
    }
  }
  const beams: THREE.Matrix4[] = [];
  const [from, to, way, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
  for (const { a, b, sharp, count } of edges.values()) {
    if (!sharp && count > 1) continue;
    from.fromArray(positions, places[a]);
    to.fromArray(positions, places[b]);
    const length = from.distanceTo(to);
    if (length < SHORTEST) continue;
    size.copy(to).sub(from).divideScalar(length);
    way.setFromUnitVectors(UP, size);
    beams.push(new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), way, size.set(THICK, length + THICK * 0.6, THICK)));
  }
  return beams;
}
