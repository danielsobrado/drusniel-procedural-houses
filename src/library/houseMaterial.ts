import { normalizeHouseRecipe, type HouseRecipe } from './HouseRecipe';

/**
 * Gives a whole family (`walls`, `stone`, `wood`, `roof`, `metal`) a material preset, or with null its own
 * look back. An archetype files its rendered walls under `mortar` and a free-form house under `walls`:
 * this sets both, so that "walls" means the walls of any house.
 */
export function withHouseMaterial(recipe: HouseRecipe, family: string, preset: string | null): HouseRecipe {
  const materialDefaults: Record<string, string> = {};
  for (const [name, id] of Object.entries(recipe.materialDefaults)) if (id) materialDefaults[name] = id;
  for (const name of family === 'walls' ? ['walls', 'mortar'] : [family]) {
    if (preset) materialDefaults[name] = preset;
    else delete materialDefaults[name];
  }
  return normalizeHouseRecipe({ ...recipe, materialDefaults });
}
