import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';

/**
 * One small tiling noise texture, made in code, that every weathering layer reads.
 * R soft patches, G fine fBm, B grit, A distance to the nearest crack.
 * R, G and B have a mean of 0.5 and a spread of 0.2. `cells` is how many noise units a tile spans.
 */
const SIZE = 256;
const SPREAD = 0.2;
export const NOISE = Object.freeze({
  patch: Object.freeze({ channel: 'r', cells: 16 }),
  fbm: Object.freeze({ channel: 'g', cells: 16 }),
  grit: Object.freeze({ channel: 'b', cells: 64 }),
  cracks: Object.freeze({ channel: 'a', cells: 20 }),
});

function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise that repeats every `cells`. */
function tilingNoise(u, v, cells, seed) {
  const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y;
  const corner = (dx, dy) => {
    const angle = hash((x + dx) % cells, (y + dy) % cells, seed) * Math.PI * 2;
    return Math.cos(angle) * (fx - dx) + Math.sin(angle) * (fy - dy);
  };
  const sx = fade(fx), sy = fade(fy);
  const top = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * sx;
  const foot = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * sx;
  return top + (foot - top) * sy;
}

/** How far a point is from the nearest border between two scattered cells, 0..1. */
function tilingCracks(u, v, cells, seed) {
  const x = Math.floor(u), y = Math.floor(v);
  let nearest = 9, second = 9;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const cx = (x + dx + cells) % cells, cy = (y + dy + cells) % cells;
      const distance = Math.hypot(x + dx + hash(cx, cy, seed) - u, y + dy + hash(cx, cy, seed + 1) - v);
      if (distance < nearest) { second = nearest; nearest = distance; } else if (distance < second) second = distance;
    }
  }
  return Math.min(1, (second - nearest) * 1.6);
}

function normalised(field) {
  let mean = 0;
  for (const value of field) mean += value;
  mean /= field.length;
  let variance = 0;
  for (const value of field) variance += (value - mean) ** 2;
  const gain = SPREAD / Math.sqrt(variance / field.length);
  return field.map((value) => Math.min(1, Math.max(0, (value - mean) * gain + 0.5)));
}

/** The texture's pixels, RGBA, the same on every run. */
export function houseNoisePixels(size = SIZE) {
  const layers = [NOISE.patch, NOISE.fbm, NOISE.grit].map(() => new Float32Array(size * size));
  const data = new Uint8Array(size * size * 4);
  const octaves = (u, v, cells, count, seed) => {
    let sum = 0;
    for (let octave = 0; octave < count; octave += 1) {
      const scale = 2 ** octave;
      sum += tilingNoise(u * cells * scale, v * cells * scale, cells * scale, seed + octave) / scale;
    }
    return sum;
  };
  for (let y = 0, i = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1, i += 1) {
      const u = x / size, v = y / size;
      layers[0][i] = octaves(u, v, NOISE.patch.cells, 2, 11);
      layers[1][i] = octaves(u, v, NOISE.fbm.cells, 4, 29);
      layers[2][i] = octaves(u, v, NOISE.grit.cells, 2, 53);
      data[i * 4 + 3] = tilingCracks(u * NOISE.cracks.cells, v * NOISE.cracks.cells, NOISE.cracks.cells, 71) * 255;
    }
  }
  layers.map(normalised).forEach((layer, channel) => {
    for (let i = 0; i < layer.length; i += 1) data[i * 4 + channel] = Math.round(layer[i] * 255);
  });
  return data;
}

let shared = null;

/** Made on the first graded material, then shared for the page's life. */
export function houseNoiseTexture() {
  if (shared === null) {
    shared = new THREE.DataTexture(houseNoisePixels(), SIZE, SIZE, THREE.RGBAFormat);
    shared.name = 'house-noise';
    shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
    shared.magFilter = THREE.LinearFilter;
    shared.minFilter = THREE.LinearMipmapLinearFilter;
    shared.generateMipmaps = true;
    shared.anisotropy = 4;
    shared.userData.sharedSurface = true;
    shared.needsUpdate = true;
  }
  return shared;
}

/** The raw channel at a 2D point given in noise units. */
export function planarNoise(kind, point) {
  return texture(houseNoiseTexture(), point.div(kind.cells))[kind.channel];
}

/** The raw channel projected along three axes, `point` in noise units, `blend` the weight of each axis. */
export function triplanarNoise(kind, point, blend) {
  return planarNoise(kind, point.zy).mul(blend.x)
    .add(planarNoise(kind, point.xz).mul(blend.y))
    .add(planarNoise(kind, point.xy).mul(blend.z));
}

/** Project once per scale. The other channels follow the same seam weights. */
export function triplanarLayers(point, blend) {
  const noise = houseNoiseTexture();
  return texture(noise, point.zy).mul(blend.x)
    .add(texture(noise, point.xz).mul(blend.y))
    .add(texture(noise, point.xy).mul(blend.z));
}
