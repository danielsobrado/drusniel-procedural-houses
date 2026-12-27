import { SITE_BIOMES, siteTraits as traitsOf, siteWeather as weatherOf } from '../kernel/workshop/shapes/cities/ShapeCitySite.js';
import sites from '../kernel/workshop/shapes/config/sites.generated.json';

export type BiomeId = 'marine' | 'hotDesert' | 'coldDesert' | 'savanna' | 'grassland' | 'tropicalSeasonal' | 'temperateDeciduous' | 'tropicalRainforest'
  | 'temperateRainforest' | 'taiga' | 'tundra' | 'glacier' | 'wetland';
export type SiteTrait = 'cold' | 'hot' | 'damp' | 'dry' | 'high' | 'coast' | 'bare';

/**
 * The place a house stands in. A region says what its people build; the place says what the land makes of it: steep roofs
 * under snow, high feet in the wet, low eaves by the sea. What is left out is as usual for the biome.
 */
export interface HouseSite {
  readonly biome: BiomeId;
  /** Metres above the sea. */
  readonly height?: number;
  /** 0 to 1. */
  readonly humidity?: number;
  /** Kilometres to the coast. */
  readonly sea?: number;
}

export interface HouseBiome {
  readonly id: BiomeId;
  readonly label: string;
  /** Its number in a map of Azgaar's generator. */
  readonly azgaar: number;
  readonly ground: string;
  /** How thick the grass stands, 0 to 1. */
  readonly blades: number;
  readonly trees: readonly string[];
  readonly plants: readonly string[];
}

/** Weather to lay on the houses of a place: shares for `snow`, `flakes` and `wet`, and more or less than usual for the others. */
export type SiteWeather = Readonly<Record<'snow' | 'flakes' | 'moss' | 'grime' | 'wear' | 'wet', number>>;

export const HOUSE_SITE_LIMITS = Object.freeze({ height: [0, 4500], humidity: [0, 1], sea: [0, 60] } as const);

/** The 13 biomes of Azgaar's maps, in its order. */
export const HOUSE_BIOMES: readonly HouseBiome[] = Object.freeze((SITE_BIOMES as BiomeId[]).map((id, azgaar) => {
  const { label, ground, blades, trees, plants } = sites.biomes[id];
  return Object.freeze({ id, label, azgaar, ground, blades, trees, plants });
}));

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** A place with all its numbers. Null for what is no place. */
export function normalizeHouseSite(data: unknown): Required<HouseSite> | null {
  if (!isRecord(data) || !(SITE_BIOMES as unknown[]).includes(data.biome)) return null;
  const biome = data.biome as BiomeId;
  const row = sites.biomes[biome] as { humidity: number; sea?: number };
  const number = (name: keyof typeof HOUSE_SITE_LIMITS, usual: number): number => {
    const [low, high] = HOUSE_SITE_LIMITS[name];
    const value = data[name];
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : usual;
  };
  return { biome, height: number('height', sites.start.height), humidity: number('humidity', row.humidity), sea: number('sea', row.sea ?? sites.start.sea) };
}

/** What a place comes to, each 0, 1 or 2: `cold`, `damp`, `coast` and so on. */
export const siteTraits = (site: HouseSite): Readonly<Record<SiteTrait, number>> => traitsOf(site) as Record<SiteTrait, number>;

/** The same for all places where the same houses are built: use it in keys, not the numbers of a place. */
export const siteKey = (site: HouseSite | null | undefined): string => (site ? Object.values(siteTraits(site)).join('') : '');

export const siteWeather = (site: HouseSite): SiteWeather => weatherOf(site) as SiteWeather;
