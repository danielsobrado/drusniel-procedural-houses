import { bakeDaylight } from './daylightProbes';
import { Triangle, Vector3 } from 'three';
import { samples } from './surfaceSamples';
import type { OpenPart } from '../meshPieces';
import { lightIndex, type Point } from './lightIndex';
import type { LitRoom } from './roomLight';
import cfg from './roomTransport.generated.json';

export interface Transport {
  droppedRooms?: Uint32Array;
  daylightProbe?: Float32Array;
  sky?: Float32Array;
  fireStarts?: Uint32Array;
  fireIds?: Uint32Array;
  fireWeights?: Float32Array;
  positions: Float32Array;
  normals: Float32Array;
  diffuse: Float32Array;
  illumination: Uint8Array;
  starts: Uint32Array;
  senders: Uint16Array;
  weights: Float32Array;
}

function inverseBase2(value: number) {
  let out = 0,
    weight = 0.5;
  for (; value; value >>>= 1, weight *= 0.5) out += (value & 1) * weight;
  return out;
}

export function transportSamples(parts: readonly OpenPart[], lights: readonly Uint8Array[], rooms: readonly LitRoom[]) {
  let data = samples(parts, lights, rooms, cfg.cellM);
  if (data.overflow) data = samples(parts, lights, rooms, cfg.retryCellM, cfg.maxSamples, cfg.retryPlaneM);
  const { positions, normals, diffuse, illumination, ids } = data;
  const index = lightIndex(
    parts,
    Array.from(lights.at(-1) ?? [])
      .filter((_, i) => i % 2 === 1)
      .map((v) => v === 255)
  );
  const starts = [0],
    senders: number[] = [],
    weights: number[] = [];
  const moments = cfg.probes.enabled ? new Float32Array(positions.length) : null;
  const sky = new Float32Array(positions.length / 3);
  const fireStarts = [0],
    fireIds: number[] = [],
    fireWeights: number[] = [];
  let source = 0;
  const base = rooms.map((room) => {
    const id = source;
    source += room.lights.length;
    return id;
  });
  const triangle = new Triangle(),
    point = new Vector3(),
    bary = new Vector3(),
    direction = new Vector3();
  const n = new Vector3(),
    u = new Vector3(),
    v = new Vector3(),
    end = new Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    const origin: Point = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    n.fromArray(normals, i);
    const row = i / 3,
      owner = data.roomIds[row]!,
      room = rooms[owner];
    if (room) {
      let amount = 0;
      for (const {
        normal: [nx, nz],
        centre: [x, y, z],
        width,
        height,
        kind,
        depth
      } of room.plan.openings) {
        const area = (width * height) / 4;
        for (const s of [-0.25, 0.25])
          for (const t of [0.25, 0.75]) {
            const target: Point = [x - nz * s * width + (nx * depth) / 2, y + height * t, z + nx * s * width + (nz * depth) / 2];
            direction.fromArray(target).sub(point.fromArray(origin));
            const d2 = direction.lengthSq();
            direction.normalize();
            const facing = n.dot(direction),
              leaving = nx * direction.x + nz * direction.z;
            if (facing <= 0 || leaving <= 0 || index.blocked(origin, target)) continue;
            const contribution = ((facing * leaving * area) / (Math.PI * d2 + area)) * (kind === 'window' ? cfg.glassTransmission : 1);
            amount += contribution;
            if (moments) for (let k = 0; k < 3; k++) moments[i+k] = moments[i+k]! + direction.getComponent(k)*contribution;
          }
      }
      sky[row] = Math.min(1, amount);
      if (moments && amount > 1) for (let k = 0; k < 3; k++) moments[i+k] = moments[i+k]! / amount;
      room.lights.forEach(({ at, strength }, id) => {
        if (strength <= 0 || index.blocked(origin, at)) return;
        direction.fromArray(at).sub(point.fromArray(origin));
        const d2 = direction.lengthSq();
        const facing = Math.max(0.12, (n.dot(direction) * 0.75) / Math.sqrt(d2 + 0.0001) + 0.25);
        fireIds.push(base[owner]! + id);
        fireWeights.push((strength * 0.9 * facing * (n.y < -0.5 ? 0.55 : 1)) / (0.5 + d2 * 1.25));
      });
    }
    fireStarts.push(fireIds.length);
    u.set(0, 1, 0);
    if (Math.abs(n.y) > 0.9) u.set(1, 0, 0);
    u.cross(n).normalize();
    v.crossVectors(n, u);
    const hits = new Map<number, number>();
    for (let k = 0; k < cfg.rays; k++) {
      const r = Math.sqrt((k + 0.5) / cfg.rays);
      const angle = 2 * Math.PI * ((inverseBase2(k) + row * 0.61803398875) % 1);
      end
        .copy(n)
        .multiplyScalar(Math.sqrt(1 - r * r))
        .addScaledVector(u, r * Math.cos(angle))
        .addScaledVector(v, r * Math.sin(angle));
      direction.copy(end);
      end.multiplyScalar(cfg.rangeM).add(point.fromArray(origin));
      const hit = index.firstHit(origin, end.toArray());
      if (!hit) continue;
      const { indices, positions: xyz } = parts[hit.owner]!;
      triangle.a.fromArray(xyz, indices[hit.offset]! * 3);
      triangle.b.fromArray(xyz, indices[hit.offset + 1]! * 3);
      triangle.c.fromArray(xyz, indices[hit.offset + 2]! * 3);
      if (!triangle.getBarycoord(point.fromArray(hit.point), bary)) continue;
      for (let t = 0; t < 3; t++) {
        const id = ids[hit.owner]![indices[hit.offset + t]!]!;
        if (!id || id === row + 1 || point.fromArray(normals, (id - 1) * 3).dot(direction) >= 0) continue;
        const w = Math.max(0, bary.getComponent(t)) / cfg.rays;
        if (w > 0) hits.set(id, (hits.get(id) ?? 0) + w);
      }
    }
    for (const [id, weight] of [...hits].sort(([a, x], [b, y]) => y - x || a - b).slice(0, cfg.maxLinks)) {
      senders.push(id);
      weights.push(weight);
    }
    starts.push(senders.length);
  }
  const transport: Transport = {
    droppedRooms: new Uint32Array(data.dropped),
    sky,
    fireStarts: new Uint32Array(fireStarts),
    fireIds: new Uint32Array(fireIds),
    fireWeights: new Float32Array(fireWeights),
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    diffuse: new Float32Array(diffuse),
    illumination: new Uint8Array(illumination),
    starts: new Uint32Array(starts),
    senders: new Uint16Array(senders),
    weights: new Float32Array(weights)
  };
  if (moments) transport.daylightProbe = bakeDaylight(transport, moments);
  return { transport, ids };
}
