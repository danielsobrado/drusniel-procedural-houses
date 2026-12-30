import type * as THREE from 'three/webgpu';
import type { Palette, TownLook } from '../config/labConfig';
import type { Land } from '../app/land';
import type { VillagePlan } from '../app/villageLayout';

/** A surface that repeats over the ground, made on the graphics card. */
export interface GroundSurface {
  readonly color: THREE.Texture;
  readonly normal: THREE.Texture;
  /** Metres after which it repeats. */
  readonly metres: number;
}

/** Runs work that needs the renderer to itself. */
export type Alone = <Result>(work: () => Promise<Result>) => Promise<Result>;

export interface TownOrder {
  readonly look: TownLook;
  readonly palette?: Palette | null;
  readonly plan: VillagePlan;
  readonly seed: number;
  /** How many people are out, and 0 to 1 for trees and rocks. */
  readonly folk: number;
  readonly greenery: number;
  readonly land: Land;
  /** Metres to the nearest wall. */
  away(x: number, z: number): number;
}

export interface TownWeather {
  readonly snow: number;
  readonly wet: number;
  /** Towards the sun. */
  readonly sun: THREE.Vector3;
}

/** What stands and walks between the houses of a village. The code comes from the other Drusniel libraries, on demand. */
export interface TownCompany {
  readonly object: THREE.Object3D;
  /** Fills the village. False when it was called off. */
  settle(order: TownOrder, signal: AbortSignal): Promise<boolean>;
  /** Surfaces for trodden ground and paving, once settled. */
  readonly ground: { readonly earth: GroundSurface; readonly paving: GroundSurface } | null;
  readonly took: Readonly<Record<string, number>>;
  setWeather(weather: TownWeather): void;
  update(seconds: number, camera: THREE.PerspectiveCamera): void;
  clear(): void;
}
