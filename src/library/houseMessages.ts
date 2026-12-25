import type { HouseLevel, HouseMesh } from './HouseMesh';

export interface HouseRequest {
  readonly id: number;
  /** From `serializeHouseRecipe`. */
  readonly recipe: string;
  readonly levels: readonly HouseLevel[];
  readonly components: boolean;
}

export type HouseReply =
  | { readonly id: number; readonly meshes: readonly HouseMesh[] }
  | { readonly id: number; readonly error: string };
