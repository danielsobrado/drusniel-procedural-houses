import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

/** The mean colour of what a mesh is drawn with, linear: its material's colour, its texture and its vertices. Each is worked out once. */
const TEXTURES = new WeakMap(), VERTICES = new WeakMap();
const WHITE = new THREE.Color(1, 1, 1);
/** So many texels and vertices tell enough. */
const SAMPLES = 2048;

function meanOf(count, read) {
  const step = Math.max(1, Math.floor(count / SAMPLES)), sum = [0, 0, 0], one = new THREE.Color();
  let seen = 0;
  for (let index = 0; index < count; index += step, seen += 1) {
    read(index, one);
    sum[0] += one.r; sum[1] += one.g; sum[2] += one.b;
  }
  return seen ? new THREE.Color(sum[0] / seen, sum[1] / seen, sum[2] / seen) : WHITE;
}

function pixelsOf(image) {
  if (image?.data) return image.data;
  if (!image?.width || typeof OffscreenCanvas === 'undefined') return null;
  const context = new OffscreenCanvas(32, 32).getContext('2d');
  context.drawImage(image, 0, 0, 32, 32);
  return context.getImageData(0, 0, 32, 32).data;
}

export function textureMean(map) {
  if (!map) return WHITE;
  let mean = TEXTURES.get(map);
  if (mean) return mean;
  const pixels = pixelsOf(map.image);
  // One that is still loading is asked again.
  if (!pixels) return WHITE;
  mean = meanOf(pixels.length / 4, (index, one) => {
    one.setRGB(pixels[index * 4] / 255, pixels[index * 4 + 1] / 255, pixels[index * 4 + 2] / 255, map.colorSpace === THREE.SRGBColorSpace ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
  });
  TEXTURES.set(map, mean);
  return mean;
}

function vertexMean(geometry) {
  const colors = geometry?.getAttribute('color');
  if (!colors) return WHITE;
  let mean = VERTICES.get(colors);
  if (!mean) VERTICES.set(colors, mean = meanOf(colors.count, (index, one) => one.setRGB(colors.getX(index), colors.getY(index), colors.getZ(index))));
  return mean;
}

/** The scanned timber that the Lab lays under every house: a grain to paint on, and not a colour that was chosen. */
const BARE = 'pbr-timber-beam';
/** 1 where a mesh is as it was built, 0 where its design or somebody chose a material: that one keeps its colour. */
export const unchosen = () => uniform(1).onObjectUpdate(({ material }, self) => {
  self.value = (material?.userData.workshopPresetId ?? BARE) === BARE ? 1 : 0;
});

/** As a uniform of each mesh. A preset gives a material its colour after the shader was put together, so it is looked up when it is drawn. */
export const familyMean = () => uniform(new THREE.Color(1, 1, 1)).onObjectUpdate(({ material, object }, self) => {
  // A shadow is drawn with a material that has no colour.
  if (material?.color) self.value.copy(material.color).multiply(textureMean(material.map)).multiply(vertexMean(object.geometry));
});
