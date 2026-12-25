import type { HouseLevel } from '../HouseMesh';
import type { WallGround, WallMesh } from './generateWall';
import type { Wall } from './Wall';

export interface WallRequest {
  readonly id: number;
  readonly wall: Wall;
  readonly level: HouseLevel;
  readonly known: readonly string[];
  readonly ground: WallGround | null;
}

export type WallReply = { readonly id: number; readonly mesh: WallMesh } | { readonly id: number; readonly error: string };
