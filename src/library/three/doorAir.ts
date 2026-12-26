import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three/webgpu';
import { createAirMaterial } from '../../kernel/materials/houseRooms.js';
import type { HouseInterior } from '../interior/HouseInterior';

/** One pane in each open doorway, seen from the room alone, that carries the light of the air before it. */
export function createDoorAir({ rooms }: HouseInterior, shafts: object): Mesh | null {
  const positions: number[] = [];
  for (const { centre: [x, y, z], normal: [nx, nz], width, height } of rooms.flatMap(({ openings }) => openings.filter(({ kind }) => kind !== 'window'))) {
    const at = (side: number, up: number): number[] => [x - nz * width / 2 * side, y + up * height, z + nx * width / 2 * side];
    const [a, b, c, d] = [at(-1, 0), at(1, 0), at(1, 1), at(-1, 1)] as [number[], number[], number[], number[]];
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  if (positions.length === 0) return null;
  const pane = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)), createAirMaterial(shafts as never));
  pane.name = 'door-air';
  pane.renderOrder = 2;
  return pane;
}
