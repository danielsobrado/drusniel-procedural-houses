import { Vector3 } from 'three';
import { loosePieces, type OpenPart } from '../meshPieces';
import type { LitRoom } from './roomLight';
import cfg from './roomTransport.generated.json';

export function samples(parts: readonly OpenPart[], lights: readonly Uint8Array[], rooms: readonly LitRoom[], cell: number, limit = cfg.maxSamples) {
  const positions: number[] = [],
    normals: number[] = [],
    diffuse: number[] = [],
    illumination: number[] = [];
  const dot = Math.cos((cfg.maxNormalDegrees * Math.PI) / 180);
  const roomIds: number[] = [];
  let overflow = false;
  const ids = parts.map(part => new Uint16Array(part.positions.length / 3));
  const order = rooms.map(({plan}, id) => ({
    id, area: plan.openings.reduce((sum, opening) => sum + opening.width * opening.height, 0)
  })).sort((a,b) => b.area - a.area || a.id - b.id);
  const groups = parts.map(part => {
    const byRoom = new Map<number,number[]>();
    const component = new Uint32Array(part.positions.length/3);
    if (!part.samples || ['glow','recess','water','foliage'].includes(part.slot)) return { byRoom, component };
    loosePieces(part).forEach((faces, group) => {
      for (const face of faces) for (let k=0;k<3;k++) component[part.indices[face+k]!] = group;
    });
    part.samples.forEach((owner, vertex) => {
      if (!owner) return;
      const vertices = byRoom.get(owner-1);
      if (vertices) vertices.push(vertex);
      else byRoom.set(owner-1,[vertex]);
    });
    return { byRoom, component };
  });
  const dropped:number[]=[];
  const normal = new Vector3();
  for (const {id} of order) {
    const first=roomIds.length;
    let over=false;
    collect: for (let part=0;part<parts.length;part++) {
      const {positions:xyz,normals:n,colors,surface,slot}=parts[part]!;
      const {component,byRoom}=groups[part]!;
      const cells = new Map<string,number[]>();
      const out=ids[part]!, light=lights[part]!;
      for(const i of byRoom.get(id) ?? []) {
        if (light[i*2]===255 || light[i*2+1]===255) continue;
        const j = i * 3;
        normal.fromArray(n, j).normalize();
        const key = [component[i], Math.floor(xyz[j]! / cell), Math.floor(xyz[j + 1]! / cell), Math.floor(xyz[j + 2]! / cell), surface?.[4 * i + 2]].join(
          '/'
        );
        const list = cells.get(key) ?? [];
        const found = list.find((k) => normal.x * normals[k * 3]! + normal.y * normals[k * 3 + 1]! + normal.z * normals[k * 3 + 2]! >= dot);
        if (found !== undefined) {
          out[i] = found + 1;
          continue;
        }
        if (positions.length >= 3 * limit) {
          overflow = over = true;
          break collect;
        }
        list.push(positions.length / 3);
        cells.set(key, list);
        out[i] = positions.length / 3 + 1;
        roomIds.push(id);
        illumination.push(light[i * 2]!, light[i * 2 + 1]!);
        normals.push(normal.x, normal.y, normal.z);
        const metal = (surface?.[i * 4 + 1] ?? (slot === 'metal' ? 255 : 0)) / 255;
        for (let k = 0; k < 3; k++) {
          positions.push(xyz[j + k]! + normal.getComponent(k) * cfg.epsilonM * 2);
          diffuse.push(Math.min(0.9, Math.max(0, colors?.[j + k] ?? 0.45) * (1 - metal)));
        }
      }
    }
    if (!over) continue;
    // Keep a room entirely on the previous bake if its samples do not fit.
    dropped.push(id);
    positions.length=normals.length=diffuse.length=first*3;
    illumination.length=first*2;
    roomIds.length=first;
    groups.forEach(({byRoom},part) => {
      for(const vertex of byRoom.get(id) ?? []) ids[part]![vertex]=0;
    });
  }
  return { positions, normals, diffuse, illumination, ids, overflow, roomIds, dropped };
}
