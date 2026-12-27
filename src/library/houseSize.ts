import { houseStoreyBoxes } from '../kernel/workshop/village/HouseGenerator.js';
import { HOUSE_LIMITS, type HouseRecipe, type HouseRecipeInput } from './HouseRecipe';
import { sketchHouse } from './sketchHouse';

/** Metres, and degrees for `roofPitch`. */
export type HouseDimension = 'width' | 'depth' | 'height' | 'roofPitch';
export type HouseSize = { readonly [Key in HouseDimension]?: number };

const DIMENSIONS: readonly HouseDimension[] = ['width', 'depth', 'height', 'roofPitch'];

const rolls = ({ archetype, variant }: HouseRecipe): boolean => archetype === 'house' && variant === 'generated';

/**
 * What changes in a recipe when its house gets another size. A house that was rolled from its seed keeps the size of the
 * first throw, or every few decimetres would throw another house.
 */
export function resizedHouse(recipe: HouseRecipe, size: HouseSize): HouseRecipeInput {
  if (!rolls(recipe) || recipe.rolledAt || !('width' in size || 'depth' in size || 'height' in size)) return size;
  const { width, depth, height } = recipe;
  return { ...size, rolledAt: { width, depth, height } };
}

/** The sizes a design really follows: a cottage of 4 m is built 6 m wide, so 6 is its least. */
export function houseSizeLimits(recipe: HouseRecipe): Readonly<Record<HouseDimension, readonly [number, number]>> {
  const steady = { ...recipe, ...resizedHouse(recipe, { width: recipe.width }) } as HouseRecipe;
  return Object.fromEntries(DIMENSIONS.map((dimension) => {
    const [low, high] = HOUSE_LIMITS[dimension];
    if (recipe.archetype !== 'house') return [dimension, [low, high]];
    const fine = dimension === 'roofPitch' ? 1 : 0.1;
    const shape = (value: number): string => {
      const asked = { ...steady, [dimension]: value };
      return JSON.stringify(dimension === 'roofPitch' ? sketchHouse(asked)?.ridge[1] : houseStoreyBoxes(asked));
    };
    /** The end of the stretch, from `end` on, over which nothing changes. */
    const follow = (end: number, other: number): number => {
      const still = shape(end);
      if (shape(other) === still) return end;
      let [same, changed] = [end, other];
      while (Math.abs(changed - same) > fine / 2) {
        const middle = (same + changed) / 2;
        if (shape(middle) === still) same = middle;
        else changed = middle;
      }
      return Number((Math.round((same + changed) / 2 / fine) * fine).toFixed(2));
    };
    return [dimension, [follow(low, high), follow(high, low)]];
  })) as unknown as Record<HouseDimension, readonly [number, number]>;
}
