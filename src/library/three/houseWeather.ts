import type { Color } from 'three/webgpu';
import { HOUSE_WEATHER as shared, createHouseWeather as create } from '../../kernel/materials/houseWeather.js';

export interface HouseWeatherValues {
  /** 0 by day, 1 with every window lit. */
  readonly dusk: number;
  /** 0 bare to 1 thick. */
  readonly snow: number;
  /** 0 dry to 1 soaked. */
  readonly wet: number;
  /** Multipliers on what the recipe's weathering gives. */
  readonly moss: number;
  readonly grime: number;
  readonly wear: number;
  /** How much of the ground rain has splashed on the foot of the walls, and moss grown there. */
  readonly soil: number;
  /** A look: see `houseLook`. */
  readonly calm: number;
  readonly relief: number;
  readonly fine: number;
  readonly chroma: number;
  readonly timber: number;
  readonly traces: number;
  readonly amber: number;
  readonly heraldry: number;
  /** How far surfaces that nobody gave a material take the colours of `paints`. */
  readonly paint: number;
}

/** What stands around a house and marks it. Changing it is free: nothing is rebuilt. */
export interface HouseWeather {
  /** The colour of the ground, linear: it climbs the foot of the walls. */
  readonly soilColor: { readonly value: Color };
  /** What each family of surfaces is painted, linear. */
  readonly paints: Readonly<Record<'plaster' | 'timber' | 'roof' | 'stone', { readonly value: Color }>>;
  set(values: Partial<HouseWeatherValues>): void;
}

export function createHouseWeather(values: Partial<HouseWeatherValues> = {}): HouseWeather {
  return create(values) as unknown as HouseWeather;
}

/** The weather of every house that was not given its own. */
export const HOUSE_WEATHER = shared as unknown as HouseWeather;
