import {
  WORKSHOP_ARCHETYPE_DEFAULTS,
  getWorkshopVariant
} from '../kernel/workshop/ProceduralWorkshopArchetypeCatalog.js';
import type { HouseEdits } from './extend/edits';
import { normalizeProceduralRecipe, serializeProceduralRecipe } from '../kernel/workshop/ProceduralAssetStore.js';

export type HouseArchetype = 'house' | 'manor' | 'tower' | 'square-tower' | 'gatehouse' | 'wall' | 'prop';
export type HouseStoneStyle = 'granite' | 'limestone' | 'sandstone';
export type HouseRoofStyle = 'battlements' | 'slate' | 'terracotta';
export type HouseFinish = 'masonry' | 'ochre' | 'limewash' | 'rose';
/** What stands at the corners of a village house's rendered storeys and trims their openings: timber, stone corners, or stone throughout. */
export type HouseDressing = 'timber' | 'quoined' | 'stone';

/** A move, turn and resize of one component, in metres and radians, against where the design puts it. */
export interface HouseComponentTransform {
  readonly position: readonly [number, number, number];
  readonly rotation: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
}

/** Everything that decides a house. The same recipe always gives the same house. */
export interface HouseRecipe {
  readonly archetype: HouseArchetype;
  /** The design within an archetype that has several: `house` and `prop`. */
  readonly variant?: string;
  readonly style: HouseStoneStyle;
  readonly topStyle: HouseRoofStyle;
  readonly finish: HouseFinish;
  readonly shape: 'classic' | 'stepped' | 'tapered';
  readonly towerSide: 'left' | 'right' | 'none';
  readonly walls: 'default' | 'logs';
  /**
   * Houses only, and present only when set: what stands at the corners and trims the openings. `quoined` and `stone` houses
   * rise straight, with no jetties.
   */
  readonly dressing?: HouseDressing;
  /** Towers, gatehouses and manors only, and present only when set: corners and openings of cut stone, each stone different. */
  readonly stonework?: 'hewn';
  /** Metres. For castle archetypes `depth` is a wall thickness factor. */
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly roofScale: number;
  readonly roofOverhang: number;
  readonly roofPitch: number;
  readonly seed: number;
  /** 1 plain, 2 normal, 3 fine. */
  readonly detail: number;
  readonly weathering: number;
  readonly irregularity: number;
  readonly windows: boolean;
  readonly ivy: boolean;
  /** Free-form volumes. When it has any, they replace the archetype. */
  readonly composition: { readonly version: number; readonly primitives: readonly object[] };
  /** Material presets of the recipe's own, beside the built-in ones. */
  readonly materialLibrary: { readonly presets: Readonly<Record<string, object>>; readonly sources: Readonly<Record<string, object>> };
  /** Material preset by family, such as `roof` or `walls`. */
  readonly materialDefaults: Readonly<Record<string, string | null>>;
  /** Material preset by region id, over the family's. */
  readonly materialAreaOverrides: Readonly<Record<string, string | null>>;
  readonly componentTransforms: Readonly<Record<string, HouseComponentTransform>>;
  /** What the building is for and where it stands, such as `{ use: 'tavern', region: 'zuraldi' }`. It furnishes the rooms and moves no wall. */
  readonly context?: { readonly region?: string; readonly use?: string };
  /** Walls pulled out and extensions added, of a house of one archetype. `editHouse` puts them there; a free-form house gets them as volumes. */
  readonly edits?: HouseEdits;
  /** The size a rolled house (`variant: 'generated'`) was thrown at, once it has been resized; see `resizedHouse`. */
  readonly rolledAt?: { readonly width: number; readonly depth: number; readonly height: number };
}

/** What a caller has to give: any part of a recipe. The rest takes the archetype's own proportions. */
export type HouseRecipeInput = { readonly [Key in keyof HouseRecipe]?: HouseRecipe[Key] | undefined };

export const HOUSE_LIMITS = Object.freeze({
  width: [2, 16],
  depth: [1, 12],
  height: [2, 14],
  roofScale: [0.55, 2],
  roofOverhang: [0.1, 0.9],
  roofPitch: [15, 60],
  weathering: [0, 1],
  irregularity: [0, 1],
  detail: [1, 3],
  seed: [0, 0x7fffffff]
} as const);

const DOCUMENT = 'drusniel-house';
/** Version 2 is version 1 with a `dressing` or `stonework`. A recipe without either stays version 1, so that older libraries still read it. */
const DOCUMENT_VERSIONS: readonly unknown[] = [1, 2];
const documentVersion = ({ dressing, stonework }: HouseRecipe): number => (dressing || stonework ? 2 : 1);

function archetypeDefaults(input: HouseRecipeInput): object {
  const archetype = input.archetype ?? 'wall';
  const design = getWorkshopVariant(archetype, input.variant);
  if (design) {
    const { label: _label, ...defaults } = design.defaults as { label: string };
    return defaults;
  }
  return (WORKSHOP_ARCHETYPE_DEFAULTS as Record<string, object>)[archetype] ?? {};
}

/**
 * Checks a recipe and fills in what it leaves out. Throws an Error that names the wrong field. A field that the library
 * does not know, or that means nothing to the archetype, is dropped, or refused when `strict`.
 */
export function normalizeHouseRecipe(input: HouseRecipeInput, { strict = false }: { readonly strict?: boolean } = {}): HouseRecipe {
  const given = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
  const recipe = normalizeProceduralRecipe({ ...archetypeDefaults(input), ...given }) as unknown as HouseRecipe;
  if (strict) {
    const lost = Object.keys(given).filter((field) => given[field] !== null && !(field in recipe));
    if (lost.length) throw new Error(`House recipe has unknown fields: ${lost.join(', ')}.`);
  }
  return recipe;
}

/** A recipe as JSON text, to keep or to send. */
export function serializeHouseRecipe(recipe: HouseRecipe): string {
  return JSON.stringify({ format: DOCUMENT, version: documentVersion(recipe), recipe: serializeProceduralRecipe(recipe) });
}

/** Reads what `serializeHouseRecipe` wrote. */
export function parseHouseRecipe(text: string): HouseRecipe {
  const document = JSON.parse(text) as { format?: unknown; version?: unknown; recipe?: HouseRecipeInput } | null;
  if (document?.format !== DOCUMENT) throw new Error('This is not a house recipe.');
  if (!DOCUMENT_VERSIONS.includes(document.version)) throw new Error(`House recipe version ${String(document.version)} is not supported.`);
  if (typeof document.recipe !== 'object' || document.recipe === null) throw new Error('The house recipe is empty.');
  return normalizeHouseRecipe(document.recipe);
}
