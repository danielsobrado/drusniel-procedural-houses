import { OPENING_RULES as RULES, OPENING_RULES_KEY as RULES_KEY } from '../kernel/architecture/OpeningRules.generated.js';
import { createRandom as randomOf, mixSeed as mix } from '../kernel/workshop/ProceduralRandom.js';
import { projectedUvAt as projectAt, WORKSHOP_UV_DENSITY as DENSITY } from '../kernel/workshop/WorkshopProjectedUv.js';

/*
 * What an app has to do exactly as the houses do, so that its own pieces fit beside them. Plain numbers and functions only: no
 * three.js, no materials. The rest of the kernel stays inside the package.
 */

/** Room that a door or a window needs before it is made, in metres. */
export interface OpeningRoom {
  readonly width: number;
  readonly height: number;
  /** Open room in front of it. */
  readonly ahead: number;
}

export interface OpeningRules {
  /** `threshold`: the most that a door's foot may stand above the ground before it. */
  readonly door: OpeningRoom & { readonly threshold: number };
  /** `sill`: the least height of a window's foot above the floor. */
  readonly window: OpeningRoom & { readonly sill: number };
  /** Wall left between two openings. */
  readonly apart: number;
  /** Wall left between an opening and a corner. */
  readonly edge: number;
  /** What is tried, in this order, when an opening has no room where it was wanted. */
  readonly fit: { readonly sizes: readonly number[]; readonly up: readonly number[]; readonly along: readonly number[] };
}

/** Where a door or a window may be, in everything that is generated. */
export const OPENING_RULES: OpeningRules = RULES;

/** Changes with the rules. Keep it with a plan that was made under them. */
export const OPENING_RULES_KEY: string = RULES_KEY;

/** Numbers from 0 up to 1 that follow from the seed: the same on every machine. */
export const createRandom: (seed: number) => () => number = randomOf;

/** A new seed out of a seed and a number, for a part that should differ from its neighbour. */
export const mixSeed: (seed: number, value: number) => number = mix;

/** Repeats of a texture on a metre of wall. */
export const WORKSHOP_UV_DENSITY: number = DENSITY;

/** Writes `uv[offset]` and `uv[offset + 1]` for a vertex and its normal, projected from the side that it faces most. */
export const projectedUvAt: (
  uv: Float32Array | number[], offset: number,
  px: number, py: number, pz: number,
  nx: number, ny: number, nz: number,
  density?: number
) => void = projectAt;
