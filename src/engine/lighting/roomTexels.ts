import { DataUtils } from 'three';

export const roomWidth = 128;

export function texelCount(samples: number): number {
  return roomWidth * Math.ceil((samples + 1) / roomWidth);
}

/** Texel zero is reserved for vertices that keep the original room bake. */
export function roomTexels(values: Float32Array) {
  const result = new Uint16Array(texelCount(values.length / 3) * 4);
  for (let j = 0; j < values.length; j += 3) {
    const dst = (j / 3 + 1) * 4;
    for (let k = 0; k < 3; k++) {
      const value = values[j + k]!;
      if (!Number.isFinite(value) || value < 0) throw new Error('Invalid room radiance');
      result[dst + k] = DataUtils.toHalfFloat(Math.min(value, 65504));
    }
    result[dst + 3] = DataUtils.toHalfFloat(1);
  }
  return result;
}
