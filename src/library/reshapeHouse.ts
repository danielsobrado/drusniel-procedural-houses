import { normalizeHouseRecipe, type HouseRecipe } from './HouseRecipe';

/** What to change on every volume of a free-form house. 1 leaves the roof as designed; `age` is added. */
export interface HouseReshape {
  readonly roofRise: number;
  readonly roofOverhang: number;
  readonly roofSweep: number;
  readonly roofSag: number;
  /** 0 as designed; up to 1 older, down to -1 newer. */
  readonly age: number;
}

export const HOUSE_RESHAPE_LIMITS = Object.freeze({
  roofRise: [0.6, 1.5],
  roofOverhang: [0.2, 2],
  roofSweep: [0, 2],
  roofSag: [0, 3],
  age: [-1, 1]
} as const satisfies Record<keyof HouseReshape, readonly [number, number]>);

interface Volume {
  readonly age?: number;
  readonly roof?: Readonly<Record<string, unknown>>;
}

/** The field each change scales, and what the generator can build: metres, but for the sweep's share. */
const ROOF_FIELDS = {
  roofRise: { field: 'rise', built: [0.2, 16] },
  roofOverhang: { field: 'overhang', built: [0.05, 1.5] },
  roofSweep: { field: 'sweep', built: [0, 1] },
  roofSag: { field: 'sag', built: [0, 0.5] }
} as const;

const clamp = (value: number, [low, high]: readonly [number, number]): number => Math.min(high, Math.max(low, value));

function within(value: number, limits: readonly [number, number], name: string): number {
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number.`);
  return clamp(value, limits);
}

/** The same free-form design with other roofs or another age. A house of one archetype comes back unchanged. */
export function reshapeHouse(recipe: HouseRecipe, changes: Partial<HouseReshape>): HouseRecipe {
  const { primitives } = recipe.composition;
  if (primitives.length === 0) return recipe;
  const next = primitives.map((entry) => {
    const volume = entry as Volume;
    const changed: { age?: number; roof?: Record<string, unknown> } = {};
    if (changes.age !== undefined && typeof volume.age === 'number') {
      changed.age = clamp(volume.age + within(changes.age, HOUSE_RESHAPE_LIMITS.age, 'age'), [0, 1]);
    }
    if (volume.roof) {
      const roof: Record<string, unknown> = { ...volume.roof };
      for (const name of Object.keys(ROOF_FIELDS) as (keyof typeof ROOF_FIELDS)[]) {
        const { field, built } = ROOF_FIELDS[name];
        const factor = changes[name];
        const value = roof[field];
        if (factor !== undefined && typeof value === 'number') {
          roof[field] = clamp(value * within(factor, HOUSE_RESHAPE_LIMITS[name], name), built);
        }
      }
      changed.roof = roof;
    }
    return { ...volume, ...changed };
  });
  return normalizeHouseRecipe({ ...recipe, composition: { ...recipe.composition, primitives: next } });
}
