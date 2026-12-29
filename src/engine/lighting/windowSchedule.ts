import { lighting } from './LightingPolicy';

/** Stable across culling, rotation, level changes and opening the house. */
export function lampLevel(seed: number, x: number, z: number, dusk: number): number {
  if (lighting.profile === 'legacy') return 1;
  let key = seed ^ Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(z * 100), 19349663);
  key = Math.imul(key ^ (key >>> 16), 0x45d9f3b);
  const phase = ((key ^ (key >>> 16)) >>> 0) / 4294967296;
  const t = Math.min(1, Math.max(0, (dusk - phase * lighting.lampSpread) / (1 - lighting.lampSpread)));
  return lighting.lampFloor + (1 - lighting.lampFloor) * t * t * (3 - 2 * t);
}
