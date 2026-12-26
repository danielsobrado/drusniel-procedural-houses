import { BufferGeometry, DataTexture, Float32BufferAttribute, LinearFilter, Mesh, RedFormat, UnsignedByteType, type Material } from 'three/webgpu';
import { CONTACT_REACH, createContactMaterial } from '../../kernel/materials/groundContact.js';
import type { Footprint } from '../footprint';
import { HOUSE_WEATHER, type HouseWeather } from './houseWeather';

/** Samples from its edge at which a covered place counts as indoors. */
const UNDER = 2;

/** What joins a house to the ground: a flat piece that lies round its foot. Copies of a house can share it. */
export interface GroundContact {
  readonly mesh: Mesh;
  dispose(): void;
}

export function createGroundContact({ x0, z0, step, columns, rows, distances }: Footprint, weather: HouseWeather = HOUSE_WEATHER): GroundContact {
  const width = Math.ceil(columns / 4) * 4;
  const data = new Uint8Array(width * rows).fill(255);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      // Well inside there is a floor, and nothing of this may show through it.
      const deep = [-UNDER, 0, UNDER].every((c) => [-UNDER, 0, UNDER].every((r) => distances[(row + r) * columns + column + c] === 0));
      data[row * width + column] = deep ? 255 : Math.min(255, ((distances[row * columns + column] as number) / CONTACT_REACH) * 255);
    }
  }
  const map = new DataTexture(data, width, rows, RedFormat, UnsignedByteType);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const [x1, z1] = [x0 + (columns - 1) * step, z0 + (rows - 1) * step];
  const [u0, u1, v0, v1] = [0.5 / width, (columns - 0.5) / width, 0.5 / rows, (rows - 0.5) / rows];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0], 3));
  geometry.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([u0, v0, u0, v1, u1, v1, u1, v0], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const material = createContactMaterial(map, weather as never) as Material;
  const mesh = new Mesh(geometry, material);
  mesh.name = 'ground-contact';
  mesh.position.y = 0.006;
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  return {
    mesh,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      map.dispose();
    }
  };
}
