import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three/webgpu';
import { normalMap, texture, vec2, mix, float } from 'three/tsl';
import { craft } from '../craft/settings.generated.js';
import { BOARD_COURSE } from '../workshop/shapes/ShapeBoarding.js';

const cfg = craft.bake;
const size = cfg.resolution;
const tau = 2 * Math.PI;
const profiles = new Map();

/** Rasterize the overlapping lip or the circular log section in metres. Alpha holds cavity light. */
export function bakePixels(kind) {
  const logs = kind === 'logs';
  const width = logs ? cfg.logLength : cfg.tileColumns * craft.courses.width;
  const height = logs ? BOARD_COURSE.logs : cfg.tileRows * craft.courses.exposure;
  const heights = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    const row = Math.floor(v * cfg.tileRows);
    const t = v * cfg.tileRows - row;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const i = y * size + x;
      if (logs) {
        const belly = Math.sqrt(4 * v * (1 - v));
        const grain = Math.sin(tau * (v * 12 + 0.2 * Math.sin(tau * u)));
        heights[i] = cfg.logDepth * belly + 0.00065 * grain;
        data[i * 4 + 3] = 255 * (0.6 + 0.37 * belly + 0.025 * grain);
      } else {
        const s = (u * cfg.tileColumns + (row % 2) * 0.5) % 1;
        const edge = Math.min(1, Math.min(s, 1 - s) * 18);
        const lip = Math.min(1, (1 - t) * 14);
        heights[i] = cfg.tileDepth * (0.24 + 0.76 * t) * lip * (0.65 + 0.35 * edge);
        data[i * 4 + 3] = 255 * (0.76 + 0.24 * Math.min(edge, lip, t * 10));
      }
    }
  }
  const sample = (x, y) => heights[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (sample(x - 1, y) - sample(x + 1, y)) * size / (2 * width);
    const dy = (sample(x, y - 1) - sample(x, y + 1)) * size / (2 * height);
    const gain = 127.5 / Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    data[i] = Math.round(127.5 + dx * gain);
    data[i + 1] = Math.round(127.5 + dy * gain);
    data[i + 2] = Math.round(127.5 + gain);
  }
  return data;
}

function acquire(kind) {
  let entry = profiles.get(kind);
  if (!entry) {
    const map = new DataTexture(bakePixels(kind), size, size);
    map.name = 'house-relief-' + kind;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.anisotropy = 4;
    map.needsUpdate = true;
    entry = { map, refs: 0 };
    profiles.set(kind, entry);
  }
  entry.refs++;
  return entry;
}

/** One variant per base material and profile. Base maps remain owned by the house. */
export function distanceMaterials(weather) {
  const variants = new Map();
  return {
    get(source, kind) {
      if (!kind) return source;
      const key = source.uuid + kind;
      if (!variants.has(key)) {
        const material = source.clone();
        const entry = acquire(kind);
        const packed = texture(entry.map);
        material.normalMap = entry.map;
        material.normalScale.set(1, 1);
        material.bumpMap = null;
        material.normalNode = normalMap(packed, vec2(weather.relief.mul(weather.snow.mul(0.65).oneMinus())));
        material.colorNode = source.colorNode.mul(mix(packed.a, float(1), weather.snow));
        variants.set(key, { material, kind, entry });
      }
      return variants.get(key).material;
    },
    materials: () => Array.from(variants.values(), v => v.material),
    dispose() {
      for (const { material, entry, kind } of variants.values()) {
        material.dispose();
        if (--entry.refs === 0) {
          entry.map.dispose();
          profiles.delete(kind);
        }
      }
      variants.clear();
    },
  };
}
