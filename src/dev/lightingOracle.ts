import { Ray, Vector3 } from 'three';
import { solveRoom } from '../engine/lighting/solveRoom';
import type { LitRoom } from '../library/interior/roomLight';
import type { OpenPart } from '../library/meshPieces';
import { transportSamples } from '../library/interior/transportSamples';

const colour = [0.8, 0.2, 0.1] as const;
const light = { sun: [1, 0, 0], power: [0, 0, 0], daylight: [1, 1, 1], dusk: 0 } as const;
const opening = { centre: [6, -1, 2], normal: [1, 0], width: 2, height: 2, depth: 0, kind: 'arch', reach: 8 } as const;

function surface(points: number[], faces: number[], normal: number[], owner: number): OpenPart {
  const count = points.length / 3;
  return {
    slot: 'wood',
    component: null,
    preset: null,
    region: null,
    uvs: null,
    positions: new Float32Array(points),
    indices: new Uint16Array(faces),
    samples: new Uint16Array(count).fill(owner),
    normals: new Float32Array(Array(count).fill(normal).flat()),
    colors: new Float32Array(Array(count).fill(colour).flat())
  };
}

function walls(divided: boolean) {
  const parts = [-2, 2].map((z, i) =>
    surface([-1.4, -2, z - 2, -1.4, 2, z - 2, -1.4, 2, z + 2, -1.4, -2, z + 2, -1.4, 0, z], [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4], [1, 0, 0], i + 1)
  );
  if (divided) parts.push(surface([-2, -3, 0, 7, -3, 0, 7, 3, 0, -2, 3, 0], [0, 1, 2, 0, 2, 3], [0, 0, 1], 0));
  return parts;
}

function receivers() {
  return [-2, 2].map((z, i) => {
    const points: number[] = [];
    for (let j = 0; j < 16; j++) points.push(0, ((j % 4) - 1.5) * 0.4, z + (Math.floor(j / 4) - 1.5) * 0.4);
    return surface(points, [], [-1, 0, 0], i + 1);
  });
}

function candidate(divided: boolean) {
  const parts = [...walls(divided), ...receivers()];
  const rooms = [0, 1].map((i) => ({ lights: [], plan: { openings: i || !divided ? [opening] : [] } })) as unknown as LitRoom[];
  const { transport, ids } = transportSamples(
    parts,
    parts.map((p) => new Uint8Array((p.positions.length / 3) * 2)),
    rooms
  );
  const result = solveRoom(transport, light);
  return ids.slice(-2).flatMap((row) =>
    Array.from(row, (id) => {
      if (!id) throw Error('Oracle fixture lost a receiver');
      return result[3 * (id - 1)]! / colour[0];
    })
  );
}

// Independent triangle scans and aperture quadrature. No indexing, link cap or vertex sharing.
function reference(rays: number) {
  const triangles = walls(true).flatMap((part, wall) => {
    const vertices = Array.from(part.indices, (i) => new Vector3().fromArray(part.positions, 3 * i));
    return Array.from({ length: vertices.length / 3 }, (_, i) => ({ wall, a: vertices[i * 3]!, b: vertices[i * 3 + 1]!, c: vertices[i * 3 + 2]! }));
  });
  const ray = new Ray(),
    hit = new Vector3(),
    target = new Vector3(),
    point = new Vector3();
  function scan(limit: number) {
    let wall = -1;
    for (const face of triangles) {
      if (!ray.intersectTriangle(face.a, face.b, face.c, false, hit)) continue;
      const d = ray.origin.distanceTo(hit);
      if (d > 0.005 && d < limit) {
        limit = d;
        wall = face.wall;
      }
    }
    if (wall >= 0) ray.at(limit, point);
    return wall;
  }
  function sky(origin: Vector3) {
    let sum = 0;
    ray.origin.copy(origin);
    for (let y = 0; y < 8; y++)
      for (let z = 0; z < 8; z++) {
        target.set(6, -1 + (y + 0.5) / 4, 1 + (z + 0.5) / 4);
        ray.direction.subVectors(target, origin);
        const d = ray.direction.length();
        ray.direction.normalize();
        if (scan(d - 0.005) < 0) sum += ray.direction.x ** 2 / 16 / (Math.PI * d * d + 1 / 16);
      }
    return sum;
  }
  const start = new Vector3(),
    sender = new Vector3();
  return receivers().flatMap((part) =>
    Array.from({ length: 16 }, (_, i) => {
      start.fromArray(part.positions, i * 3);
      start.x -= 0.01;
      let sum = 0;
      for (let j = 0; j < rays; j++) {
        const r = Math.sqrt((j + 0.5) / rays),
          theta = j * Math.PI * (3 - Math.sqrt(5));
        ray.origin.copy(start);
        ray.direction.set(-Math.sqrt(1 - r * r), r * Math.cos(theta), r * Math.sin(theta));
        const wall = scan(8);
        if (wall < 0 || wall === 2) continue;
        sender.copy(point);
        sender.x += 0.01;
        sum += sky(sender);
      }
      return sum / rays;
    })
  );
}

export function boxAccuracy() {
  const estimate = candidate(true),
    open = candidate(false);
  const coarse = reference(1024),
    fine = reference(2048);
  const total = fine.reduce((a, b) => a + b, 0);
  const error = (values: number[]) => values.reduce((sum, v, i) => sum + Math.abs(v - fine[i]!), 0) / total;
  const lit = estimate.slice(16).sort((a, b) => a - b)[8]!;
  const leak = Math.max(...estimate.slice(0, 16)) / lit;
  const response = open.slice(0, 16).sort((a, b) => a - b)[8]! / lit;
  const convergence = error(coarse),
    relativeError = error(estimate);
  const passed = total > 0 && lit > 0 && convergence <= 0.02 && relativeError <= 0.15 && leak <= 0.01 && response >= Math.max(0.05, 10 * leak);
  return { passed, relativeError, convergence, leak, response, estimate, reference: fine, linearReflectance: colour };
}
