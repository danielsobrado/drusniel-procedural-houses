import { createHouseRecipe } from '../library/presets';
import type { HouseRecipe, HouseRecipeInput } from '../library/HouseRecipe';
import type { HouseSite } from '../library/site';

/** A design as the Lab shows it. Here the scanned timber is always at hand, which the library cannot count on. */
export function labRecipe(preset: string, changes: HouseRecipeInput = {}, site: HouseSite | null = null): HouseRecipe {
  const recipe = createHouseRecipe(preset, changes, site);
  if (recipe.archetype !== 'house' || recipe.materialDefaults.wood) return recipe;
  return createHouseRecipe(preset, { ...changes, materialDefaults: { ...recipe.materialDefaults, wood: 'pbr-timber-beam' } }, site);
}
