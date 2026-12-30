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

test('lamp attributes follow visible matrices after closing and reopening a copy',()=>{
  const cottage=createHouseObject(createHouseRecipe('house-cottage'),generateHouseLevels(createHouseRecipe('house-cottage'),['near']));
  let gain=1;
  const crowd=createHouseCrowd(cottage,[{x:0,z:0,yaw:0},{x:3,z:0,yaw:Math.PI}],{windowLevel:i=>gain*(i+1)/2});
  try {
    const camera=new PerspectiveCamera(60,1.5,0.1,200);
    camera.position.set(0,3,15);
    crowd.update(camera);
    const window=drawn(crowd.object,false).find(mesh=>mesh.geometry.hasAttribute('houseLamp'))!;
    const levels=window.geometry.getAttribute('houseLamp');
    expect([levels.getX(0),levels.getX(1)]).toEqual([0.5,1]);
    crowd.show(0,false);
    crowd.update(camera);
    expect(window.count).toBe(1);
    expect(levels.getX(0)).toBe(1);
    expect(window.instanceMatrix.getX(0)).toBeCloseTo(-1);
    const revision = window.instanceMatrix.version;
    gain=0.5;
    crowd.refreshWindows();
    crowd.update(camera);
    expect(levels.getX(0)).toBe(0.5);
    expect(window.instanceMatrix.version).toBe(revision);
    crowd.show(0,true);
    crowd.update(camera);
    expect([levels.getX(0),levels.getX(1)]).toEqual([0.25,0.5]);
  } finally {
    crowd.dispose();
    cottage.dispose();
  }
});

test('screen height and parent scale change the chosen level of a stationary copy', () => {
  const crowd = createHouseCrowd(house,[{x:0,z:0,yaw:0}]);
  const camera = new PerspectiveCamera(50,1.5,0.1,1000);
  camera.position.set(0,3,70);
  const count = (height: number) => {
    crowd.update(camera,height);
    return drawn(crowd.object,false).reduce((sum,mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position").count),0);
  };
  try {
    const coarse = count(240);
    const fine = count(4320);
    expect(fine).toBeGreaterThan(coarse);
    crowd.object.scale.setScalar(0.05);
    expect(count(4320)).toBe(coarse);
    crowd.object.position.x = 500;
    expect(count(4320)).toBe(0);
  } finally { crowd.dispose(); }
});

test('indirect draws are isolated from source geometry and skip unchanged views', () => {
  const camera = new PerspectiveCamera(50, 1.5, 0.1, 2000);
  let dispatches = 0;
  const renderer = { initialized: true, backend: { isWebGPUBackend: true }, compute() { dispatches++; } } as unknown as import('three/webgpu').WebGPURenderer;
  const copies = [{x:0,z:0,yaw:0}];
  const small = createHouseCrowd(house,copies,{renderer});
  expect(small.indirect).toBe(false);
  small.dispose();
  const crowd = createHouseCrowd(house,copies,{renderer,gpuMinimum:1,windowLevel:()=>1});
  const mesh = crowd.object.children[0] as InstancedMesh;
  const source = house.levels[0]!.children[0] as InstancedMesh;
  expect(crowd.indirect).toBe(true);
  expect(mesh.geometry.index).toBe(source.geometry.index);
  expect(mesh.geometry.indirect).toBeTruthy();
  expect(source.geometry.indirect).toBeNull();
  crowd.update(camera,1080);
  crowd.update(camera,1080);
  expect(dispatches).toBe(1);
  crowd.refreshWindows();
  crowd.update(camera,1080);
  crowd.object.position.x = 10;
  crowd.update(camera,1080);
  crowd.update(camera,720);
  expect(dispatches).toBe(4);
  crowd.dispose();
  expect(source.geometry.index).toBeTruthy();
});
