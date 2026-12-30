import { Color, DataTexture, MeshStandardNodeMaterial, NoColorSpace, Vector2 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { normalizeProject, recipeOf, startProject } from '../../src/app/Project';
import { gradeHouseColor } from '../../src/kernel/materials/houseGrade.js';
import { familyMean, textureMean } from '../../src/kernel/materials/houseMean.js';
import { createHouseWeather, HOUSE_LOOKS, houseLook, type HouseLookId } from '../../src/library/three/index';
import { aboutCorner, mapsReady } from '../../src/library/three/texturedMaterial';

test('every look is one that weather takes, and as designed changes nothing', () => {
  const weather = createHouseWeather();
  const plain = Object.fromEntries(Object.keys(houseLook('designed')).map((name) => [name, (weather as unknown as Record<string, { value: number }>)[name]!.value]));
  expect(houseLook('designed')).toEqual(plain);
  for (const id of Object.keys(HOUSE_LOOKS) as HouseLookId[]) expect(() => weather.set(houseLook(id))).not.toThrow();
});

test('a project from before the looks opens as designed, and a look leaves the house alone', () => {
  const project = startProject();
  const { look: _, ...before } = project.scene;
  expect(normalizeProject({ ...project, scene: before }).scene.look).toBe('designed');
  expect(normalizeProject({ ...project, scene: { ...project.scene, look: 'no such look' } }).scene.look).toBe('designed');
  const small = normalizeProject({ ...project, scene: { ...project.scene, look: 'storybook' } });
  expect(small.scene.look).toBe('storybook');
  expect(recipeOf(small)).toEqual(recipeOf(project));
});

test('the mean of a texture is taken in linear light', () => {
  const half = new DataTexture(new Uint8Array([255, 0, 0, 255, 0, 0, 0, 255]), 2, 1);
  half.colorSpace = NoColorSpace;
  expect((textureMean(half) as Color).toArray()).toEqual([0.5, 0, 0]);
  expect(familyMean()).toBeTruthy();
});

test('the palette without a shader keeps a grey family in order and leaves an unknown one alone', () => {
  const dark = gradeHouseColor(new Color(0.2, 0.2, 0.2), 'stone') as Color;
  const light = gradeHouseColor(new Color(0.6, 0.6, 0.6), 'stone') as Color;
  expect(dark.r).toBeGreaterThan(dark.b);
  expect(light.r / dark.r).toBeCloseTo(3, 5);
  expect((gradeHouseColor(new Color(0.2, 0.3, 0.4), 'metal') as Color).toArray()).toEqual([0.2, 0.3, 0.4]);
});

test('a texture turned about its corner lies as it lay about its middle', () => {
  const texture = new DataTexture(new Uint8Array(4), 1, 1);
  texture.center.set(0.5, 0.5);
  texture.repeat.set(1.3, 1.3);
  texture.rotation = 0.7;
  texture.updateMatrix();
  const before = new Vector2(0.2, 0.9).applyMatrix3(texture.matrix);
  aboutCorner(texture).updateMatrix();
  const after = new Vector2(0.2, 0.9).applyMatrix3(texture.matrix);
  expect(after.x).toBeCloseTo(before.x, 6);
  expect(after.y).toBeCloseTo(before.y, 6);
});

test('an export waits for its textures, and says which are missing or that it was called off', async () => {
  const material = new MeshStandardNodeMaterial();
  await expect(mapsReady(material, 'roof')).resolves.toBeUndefined();
  material.map = new DataTexture(new Uint8Array(4), 1, 1);
  Object.assign(material.map.image as object, { decode: () => Promise.reject(new Error('gone')) });
  await expect(mapsReady(material, 'roof')).rejects.toThrow('The textures of roof could not be loaded.');
  Object.assign(material.map.image as object, { decode: () => new Promise(() => {}) });
  const stop = new AbortController();
  const waiting = mapsReady(material, 'roof', stop.signal);
  stop.abort();
  await expect(waiting).rejects.toThrow();
});

test('new scenes use Drusniel while a saved finish survives every switch', () => {
  const project = startProject();
  expect(project.scene.look).toBe('drusniel');
  const weather = createHouseWeather() as unknown as { heraldry: { value: number }; set: (values: object) => void };
  for (const look of ['drusniel', 'street', 'storybook', 'designed'] as const) {
    const scene = { ...project.scene, look };
    expect(normalizeProject({ ...project, scene }).scene.look).toBe(look);
    weather.set(houseLook(look));
    expect(weather.heraldry.value).toBe(look === 'drusniel' ? 1 : 0);
  }
});
