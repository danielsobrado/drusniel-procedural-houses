import { Vector3 } from 'three';
import { loosePieces, type OpenPart } from '../meshPieces';
import type { LitRoom } from './roomLight';
import cfg from './roomTransport.generated.json';

/** `plane` 0 keeps every connected piece apart; above it, pieces facing alike within that many metres of one plane share a sample. */
export function samples(parts: readonly OpenPart[], lights: readonly Uint8Array[], rooms: readonly LitRoom[], cell: number, limit = cfg.maxSamples, plane = 0) {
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
      /** The least hidden vertex of each sample: one buried in a frame or a corner would blacken the whole patch. */
      const clearest: number[] = [];
      const put = (row: number, i: number) => {
        normal.fromArray(n, i * 3).normalize();
        const metal = (surface?.[i * 4 + 1] ?? (slot === 'metal' ? 255 : 0)) / 255;
        illumination[row * 2] = light[i * 2]!;
        illumination[row * 2 + 1] = light[i * 2 + 1]!;
        for (let k = 0; k < 3; k++) {
          const at = row * 3 + k;
          normals[at] = normal.getComponent(k);
          positions[at] = xyz[i * 3 + k]! + normal.getComponent(k) * cfg.epsilonM * 2;
          diffuse[at] = Math.min(0.9, Math.max(0, colors?.[i * 3 + k] ?? 0.45) * (1 - metal));
        }
      };
      for(const i of byRoom.get(id) ?? []) {
        if (light[i*2]===255 || light[i*2+1]===255) continue;
        const j = i * 3;
        normal.fromArray(n, j).normalize();
        const key = [plane ? 0 : component[i], Math.floor(xyz[j]! / cell), Math.floor(xyz[j + 1]! / cell), Math.floor(xyz[j + 2]! / cell), surface?.[4 * i + 2]].join(
          '/'
        );
        const list = cells.get(key) ?? [];
        const found = list.find((k) => {
          const at = k * 3, x = normals[at]!, y = normals[at + 1]!, z = normals[at + 2]!;
          if (normal.x * x + normal.y * y + normal.z * z < dot) return false;
          // Kept positions stand off the surface by twice epsilon along their normal.
          return !plane || Math.abs((xyz[j]! - positions[at]!) * x + (xyz[j + 1]! - positions[at + 1]!) * y + (xyz[j + 2]! - positions[at + 2]!) * z + cfg.epsilonM * 2) <= plane;
        });
        if (found !== undefined) {
          out[i] = found + 1;
          const held = clearest[found]!;
          if (light[i * 2]! + light[i * 2 + 1]! > light[held * 2]! + light[held * 2 + 1]!) clearest[found] = i;
          continue;
        }
        if (positions.length >= 3 * limit) {
          overflow = over = true;
          break collect;
        }
        list.push(positions.length / 3);
        cells.set(key, list);
        out[i] = positions.length / 3 + 1;
        clearest[roomIds.length] = i;
        put(roomIds.length, i);
        roomIds.push(id);
      }
      clearest.forEach((vertex, row) => put(row, vertex));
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
