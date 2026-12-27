import * as THREE from 'three/webgpu';
import { createSurfaceTexturePixels } from '../../assets/proceduralTexturePixels.js';
import { shapeRandom } from './ShapeMesh.js';

/** Quiet material grain; tile joints and timber edges are already real geometry. */
export function shapeAlbedoTexture(slot, seed) {
  // The same grain as its relief, in greys.
  const grain = slot === 'wood' ? createSurfaceTexturePixels('grain', { size: 128, seed }).color : null;
  const size = 128, data = new Uint8Array(size * size * 4);
  // Composition materials already carry the authored wood/roof hue. A second
  // coloured albedo would multiply that palette into near-black timber/slate.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const noise = (shapeRandom(seed, slot, 'grain', `${x}:${y}`) - 0.5) * 5;
    const i = (y * size + x) * 4;
    for (let k = 0; k < 3; k++) data[i + k] = grain ? grain[i + k] : 245 + noise;
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8; texture.needsUpdate = true;
  return texture;
}
