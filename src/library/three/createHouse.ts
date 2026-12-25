import type { HouseLevel } from '../HouseMesh';
import { normalizeHouseRecipe, type HouseRecipeInput } from '../HouseRecipe';
import { createHouseBuilder, type HouseBuilder } from './HouseBuilder';
import { createHouseObject, type HouseObject, type HouseObjectOptions } from './houseObject';

export interface CreateHouseOptions extends HouseObjectOptions {
  /** Share one builder between houses. Without it the house is built on the page's own thread. */
  readonly builder?: HouseBuilder;
  readonly levels?: readonly HouseLevel[];
  readonly components?: boolean;
  readonly signal?: AbortSignal;
}

const onPage = createHouseBuilder();

/** From recipe to an object to add to a scene. */
export async function createHouse(input: HouseRecipeInput, options: CreateHouseOptions = {}): Promise<HouseObject> {
  const { builder = onPage, levels = ['near', 'middle', 'far'], components = false, signal, ...object } = options;
  const recipe = normalizeHouseRecipe(input);
  const meshes = await builder.build(recipe, { levels, components, ...(signal ? { signal } : {}) });
  signal?.throwIfAborted();
  return createHouseObject(recipe, meshes, object);
}
