import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { HOUSE_AO_ATTRIBUTE } from '../../kernel/materials/houseGrade.js';
import { HOUSE_ROOM_ATTRIBUTE, HOUSE_SURFACE_ATTRIBUTE } from '../../kernel/materials/houseRooms.js';
import type { HousePart } from '../HouseMesh';

/** One part as a Three.js geometry. It uses the part's arrays, without copying them. */
export function createHouseGeometry(part: HousePart): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(part.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(part.normals, 3));
  if (part.uvs) geometry.setAttribute('uv', new BufferAttribute(part.uvs, 2));
  if (part.colors) geometry.setAttribute('color', new BufferAttribute(part.colors, 3));
  // Four-byte floats: a lone byte per vertex is no WebGPU vertex format everywhere.
  geometry.setAttribute(HOUSE_AO_ATTRIBUTE, new BufferAttribute(Float32Array.from(part.occlusion, (value) => value / 255), 1));
  if (part.samples) geometry.setAttribute('houseSample', new BufferAttribute(Float32Array.from(part.samples), 1));
  if (part.room) geometry.setAttribute(HOUSE_ROOM_ATTRIBUTE, new BufferAttribute(Float32Array.from(part.room, (value) => value / 255), 2));
  if (part.surface) geometry.setAttribute(HOUSE_SURFACE_ATTRIBUTE, new BufferAttribute(part.surface, 4, true));
  geometry.setIndex(new BufferAttribute(part.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
