import { InstancedMesh, PerspectiveCamera, WebGPUCoordinateSystem, type Object3D } from 'three/webgpu';
import { expect, test } from 'vitest';
import { createFootprint, generateHouseLevels } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { createGroundContact, createHouseCrowd, createHouseObject, HOUSE_SHADOW_LAYER } from '../../src/library/three/index';

const recipe = createHouseRecipe('house-barn');
const meshes = generateHouseLevels(recipe, ['near', 'middle', 'far']);
const house = createHouseObject(recipe, meshes);
const drawn = (object: Object3D, shadow: boolean): InstancedMesh[] =>
  (object.children as InstancedMesh[]).filter((mesh) => mesh.visible && (mesh.layers.mask === 1 << HOUSE_SHADOW_LAYER) === shadow);

test('copies are drawn together, each at its level, and only those in sight', () => {
  const crowd = createHouseCrowd(house, [{ x: 0, z: 0, yaw: 0 }, { x: 4, z: -400, yaw: 1 }, { x: 0, z: 300, yaw: 0 }]);
  const camera = new PerspectiveCamera(50, 1.5, 0.1, 2000);
  camera.coordinateSystem = WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  camera.position.set(0, 3, 14);
  crowd.update(camera);
  const seen = drawn(crowd.object, false);
  expect(seen.length).toBe(house.levels[0]!.children.length + house.levels[2]!.children.length);
  expect(seen.every(({ count }) => count === 1)).toBe(true);
  // The one behind the camera still throws its shadow.
  expect(drawn(crowd.object, true).every(({ count, castShadow }) => count === 3 && castShadow)).toBe(true);
  crowd.show(0, false);
  crowd.update(camera);
  expect(drawn(crowd.object, false).length).toBe(house.levels[2]!.children.length);
  expect(drawn(crowd.object, true).every(({ count }) => count === 2)).toBe(true);
  crowd.dispose();
});

test('a ground contact lies flat round the foot', () => {
  const contact = createGroundContact(createFootprint(meshes[0]!));
  contact.mesh.geometry.computeBoundingBox();
  const { min, max } = contact.mesh.geometry.boundingBox!;
  expect(max.y - min.y).toBe(0);
  expect(max.x).toBeGreaterThan(meshes[0]!.bounds.max[0]);
  contact.dispose();
});
