import { expect, test, vi } from 'vitest';
import { Mesh, LOD, OrthographicCamera, PerspectiveCamera, Sphere, Vector3, type MeshStandardNodeMaterial } from 'three/webgpu';
import { bakePixels } from '../../src/kernel/materials/distanceBake.js';
import { generateHouseLevels } from '../../src/library/generateHouse';
import { createHouseRecipe } from '../../src/library/presets';
import { createHouseObject } from '../../src/library/three/houseObject';
import { focalPixels, projectedLevel } from '../../src/library/three/projectedDetail';

test('pixel error follows resolution, zoom, near clipping, scaling and hysteresis', () => {
  const camera = new PerspectiveCamera(90, 1, 0.1, 1000);
  const bounds = new Sphere(new Vector3(0,0,-36),1);
  const pick = (height: number, last = 0, scale = 1) => projectedLevel(camera,bounds,focalPixels(camera,height),[0,0.1,0.3],last,scale);
  expect(pick(1000)).toBe(1);
  expect(pick(2000)).toBe(0);
  expect(pick(1000,0,2)).toBe(0);
  expect(pick(300)).toBe(2);
  bounds.center.z = -33;
  expect(pick(1000)).toBe(0);
  expect(pick(1000,1)).toBe(1);
  camera.zoom = 2;
  camera.updateProjectionMatrix();
  expect(pick(1000,1)).toBe(0);
  bounds.center.z = -0.5;
  expect(pick(300,2)).toBe(0);
  const ortho = new OrthographicCamera(-50,50,50,-50);
  expect(projectedLevel(ortho,bounds,focalPixels(ortho,1000),[0,0.1,0.3],0,1)).toBe(1);
});

test.each(['logs','tiles'])('%s bake produces tangent normals and variable cavity shade', kind => {
  const pixels = bakePixels(kind);
  let min = 255, max = 0, deviation = 0;
  for (let i = 0; i < pixels.length; i+=4) {
    const length = Math.hypot(pixels[i]! - 127.5,pixels[i+1]! - 127.5,pixels[i+2]! - 127.5);
    deviation = Math.max(deviation,Math.abs(length - 127.5));
    min = Math.min(min,pixels[i+3]!);
    max = Math.max(max,pixels[i+3]!);
  }
  expect(deviation).toBeLessThan(1);
  expect(max - min).toBeGreaterThan(30);
});

test.each([['house-cottage','tiles'],['frostgard-inn-tavern','logs']])('%s has shared, disposable relief in both coarse levels', (id,kind) => {
  const recipe = createHouseRecipe(id!,{seed:7});
  const levels = generateHouseLevels(recipe,['middle','far']);
  const a = createHouseObject(recipe,levels,{viewportHeight:()=>1080});
  const b = createHouseObject(recipe,levels);
  const maps = [...a.levels,...b.levels].map(group => {
    const mesh = group.children.find(child => child.userData.housePart?.relief === kind) as Mesh;
    expect(mesh).toBeDefined();
    const material = mesh.material as MeshStandardNodeMaterial;
    expect(material.normalNode).toBeTruthy();
    expect(mesh.geometry.getAttribute('uv').count).toBe(mesh.geometry.getAttribute('position').count);
    return material.normalMap!;
  });
  expect(new Set(maps).size).toBe(1);
  const disposed = vi.fn();
  maps[0]!.addEventListener('dispose',disposed);
  const camera = new PerspectiveCamera(50,1,0.1,1000);
  camera.position.z=400;
  camera.updateMatrixWorld();
  (a.object as LOD).update(camera);
  expect((a.object as LOD).getCurrentLevel()).toBe(1);
  camera.zoom=20;
  camera.updateProjectionMatrix();
  (a.object as LOD).update(camera);
  expect((a.object as LOD).getCurrentLevel()).toBe(0);
  a.dispose();
  expect(disposed).not.toHaveBeenCalled();
  b.dispose();
  expect(disposed).toHaveBeenCalledTimes(1);
});

test('the shared material array keeps each profile in its own layer', () => {
  const recipes = ['house-cottage','frostgard-inn-tavern'].map(id => createHouseRecipe(id,{seed:7}));
  const houses = recipes.map(recipe => createHouseObject(recipe,generateHouseLevels(recipe,['far'])));
  const maps = houses.map(house => {
    const mesh = house.levels[0]!.children.find(child => child.userData.housePart?.relief) as Mesh;
    return (mesh.material as MeshStandardNodeMaterial).normalMap!;
  });
  expect(maps[0]).toBe(maps[1]);
  const {data,width,height,depth} = maps[0]!.image as {data: Uint8Array; width:number; height:number; depth:number};
  expect(depth).toBe(2);
  const stride = width*height*4;
  expect(data.slice(0,stride)).toEqual(bakePixels('tiles'));
  expect(data.slice(stride)).toEqual(bakePixels('logs'));
  houses.forEach(house => house.dispose());
});
