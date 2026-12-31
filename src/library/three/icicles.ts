import { BufferGeometry, Float32BufferAttribute, Mesh, type Material } from 'three/webgpu';
import { createIceMaterial } from '../../kernel/materials/icicles.js';
import type { HouseMesh } from '../HouseMesh';
import type { HouseWeather } from './houseWeather';

export const ICICLES = 'icicles';

/** Metres of eaves after which a row of them comes and goes. */
const PATCH = 1.1;
const LONGEST = 0.85;
/** Metres they start under the top of the roof's edge, inside it. */
const ROOT = 0.02;
const SIDES = { near: 5, street: 5, middle: 3 } as const;

function dice(seed: number): (lane: number, x: number, z: number) => number {
  return (lane, x, z) => {
    let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(lane + 1, 0xc2b2ae35) ^ Math.imul(x, 0x27d4eb2f) ^ Math.imul(z, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
}

/** Ice along the eaves, in rows with gaps. It is there from the start, and grows with the weather's snow. */
export function createIcicles({ level, eaves }: Pick<HouseMesh, 'level' | 'eaves'>, seed: number, weather: HouseWeather): Mesh | null {
  if (level === 'far' || level === 'shell' || eaves.length === 0) return null;
  const roll = dice(seed);
  const sides = SIDES[level];
  const [positions, normals, hangs, indices]: [number[], number[], number[], number[]] = [[], [], [], []];
  /** 0 to 1, smooth along the eaves. */
  const patch = (x: number, z: number): number => {
    const [u, v] = [x / PATCH, z / PATCH];
    const [c, r] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - c, v - r];
    return (roll(9, c, r) * (1 - s) + roll(9, c + 1, r) * s) * (1 - t) + (roll(9, c, r + 1) * (1 - s) + roll(9, c + 1, r + 1) * s) * t;
  };
  for (let i = 0; i < eaves.length; i += 3) {
    const [x, y, z] = [eaves[i] as number, eaves[i + 1] as number, eaves[i + 2] as number];
    const [cx, cz] = [Math.round(x * 100), Math.round(z * 100)];
    const thick = Math.max(0, (patch(x, z) - 0.25) / 0.75);
    if (roll(0, cx, cz) > 0.22 + thick * 0.78) continue;
    // The stone or board they grow from hides the first of it.
    const long = 0.17 + LONGEST * roll(1, cx, cz) ** 2.4 * (0.25 + thick * 0.75);
    if (level === 'middle' && long < 0.24) continue;
    const wide = 0.011 + long * 0.032;
    const [rx, rz] = [x + (roll(2, cx, cz) - 0.5) * 0.05, z + (roll(3, cx, cz) - 0.5) * 0.05];
    const [lx, lz] = [(roll(4, cx, cz) - 0.5) * 0.03, (roll(5, cx, cz) - 0.5) * 0.03];
    // The small ones come last.
    const from = 0.1 + 0.45 * roll(6, cx, cz);
    const first = positions.length / 3;
    // Thick at the root, a waist, and a long point.
    for (const [down, share] of [[0, 1], [0.3, 0.62], [0.72, 0.3]] as const) {
      for (let side = 0; side < sides; side += 1) {
        const angle = (side / sides) * Math.PI * 2;
        positions.push(rx + lx * down + Math.cos(angle) * wide * share, y - ROOT - long * down, rz + lz * down + Math.sin(angle) * wide * share);
        normals.push(Math.cos(angle), -0.08, Math.sin(angle));
        hangs.push(long * down, from);
      }
    }
    positions.push(rx + lx, y - ROOT - long, rz + lz);
    normals.push(0, -1, 0);
    hangs.push(long, from);
    const tip = first + sides * 3;
    for (let side = 0; side < sides; side += 1) {
      const next = (side + 1) % sides;
      for (const ring of [0, sides]) {
        const [a, b, c, d] = [first + ring + side, first + ring + next, first + ring + sides + side, first + ring + sides + next];
        indices.push(a, b, c, b, d, c);
      }
      indices.push(first + sides * 2 + side, first + sides * 2 + next, tip);
    }
  }
  if (indices.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('hang', new Float32BufferAttribute(hangs, 2));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, createIceMaterial(weather as never) as Material);
  mesh.name = ICICLES;
  mesh.receiveShadow = true;
  // Nobody paints ice: a click goes through to the house.
  mesh.raycast = () => undefined;
  return mesh;
}
