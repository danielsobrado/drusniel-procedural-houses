import type { HouseLevel, HouseMesh } from './HouseMesh';
import type { HouseStoreOptions } from './houseStore';

export type Bake = 'legacy' | 'visible' | 'transport';
export interface HouseRequest {
  readonly bake?: Bake;
  readonly id: number;
  /** From `serializeHouseRecipe`. */
  readonly recipe: string;
  readonly levels: readonly HouseLevel[];
  readonly components: boolean;
  readonly interior: boolean;
  /** Tell its stones, beams and tiles apart, so that they can move. */
  readonly pieces: boolean;
  /** Look here first, and keep here what had to be built. */
  readonly store: HouseStoreOptions | null;
}

export type HouseReply =
  | { readonly id: number; readonly meshes: readonly HouseMesh[] }
  | { readonly id: number; readonly error: string };
