import {
  WORKSHOP_ARCHETYPE_DEFAULTS,
  WORKSHOP_VARIANT_ARCHETYPES
} from '../kernel/workshop/ProceduralWorkshopArchetypeCatalog.js';
import { SHAPE_PRESETS } from '../kernel/workshop/shapes/ShapePresets.js';
import { BUILTIN_WORKSHOP_MATERIAL_PRESETS } from '../kernel/workshop/ProceduralWorkshopMaterialConfig.js';
import { contextOf } from './interior/interiorConfig';
import { normalizeHouseRecipe, type HouseArchetype, type HouseRecipe, type HouseRecipeInput } from './HouseRecipe';

/** A design to start from. */
export interface HousePreset {
  readonly id: string;
  readonly label: string;
  /** The shelf it stands on, such as "Village" or "Frostgard". */
  readonly group: string;
  /** Free-form designs are made of volumes, not of one archetype with sizes to pull. */
  readonly kind: 'archetype' | 'composition';
}

interface VariantEntry {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly defaults: { readonly label: string } & HouseRecipeInput;
}

interface ShapeEntry {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  create(): object[];
  materials?(primitives: object[]): { recipe: HouseRecipeInput; document: HouseRecipeInput };
}

const CASTLE: readonly { id: HouseArchetype; label: string; recipe?: HouseRecipeInput }[] = [
  { id: 'manor', label: 'Manor with a tower', recipe: { finish: 'limewash', topStyle: 'terracotta' } },
  { id: 'tower', label: 'Round tower' },
  { id: 'square-tower', label: 'Square tower' },
  { id: 'gatehouse', label: 'Gatehouse' },
  { id: 'wall', label: 'Curtain wall' }
];

interface Entry extends HousePreset {
  recipe(): HouseRecipeInput;
}

function variants(archetype: 'house' | 'prop'): Entry[] {
  const list = WORKSHOP_VARIANT_ARCHETYPES[archetype].variants as unknown as readonly VariantEntry[];
  return list.map(({ id, label, group }) => ({
    id: `${archetype}-${id}`,
    label,
    group: archetype === 'house' ? group : 'Props',
    kind: 'archetype',
    recipe: () => ({ archetype, variant: id })
  }));
}

const ENTRIES: ReadonlyMap<string, Entry> = new Map([
  ...variants('house'),
  ...CASTLE.map(({ id, label, recipe }): Entry => ({
    id,
    label,
    group: 'Castle',
    kind: 'archetype',
    recipe: () => ({ archetype: id, ...(WORKSHOP_ARCHETYPE_DEFAULTS as Record<string, HouseRecipeInput>)[id], ...recipe })
  })),
  ...(SHAPE_PRESETS as unknown as readonly ShapeEntry[]).map((shape): Entry => ({
    id: shape.id,
    label: shape.label,
    group: shape.group,
    kind: 'composition',
    recipe: () => {
      const primitives = shape.create();
      const look = shape.materials?.(primitives);
      return { composition: { version: 1, primitives }, ...look?.recipe, ...look?.document };
    }
  })),
  ...variants('prop')
].map((entry) => [entry.id, entry]));

/** Every design, in shelf order. */
export const HOUSE_PRESETS: readonly HousePreset[] = Object.freeze(
  [...ENTRIES.values()].map(({ id, label, group, kind }) => Object.freeze({ id, label, group, kind }))
);

/** The recipe of a preset, with anything you want different. */
export function createHouseRecipe(presetId: string, changes: HouseRecipeInput = {}): HouseRecipe {
  const entry = ENTRIES.get(presetId);
  if (!entry) throw new Error(`Unknown house preset: ${presetId}.`);
  return normalizeHouseRecipe({ context: contextOf(presetId), ...entry.recipe(), ...changes });
}

/** A material that a region or a family can be given by its id. */
export interface HouseMaterialPreset {
  readonly id: string;
  readonly label: string;
  /** The family it is meant for: walls, stone, wood, roof, metal, foliage or recess. */
  readonly family: string;
  /** sRGB hex, for a colour chip. */
  readonly color: string;
  /** Whether it loads scanned textures; see `setHouseTextureBase`. */
  readonly scanned: boolean;
}

export const HOUSE_MATERIAL_PRESETS: readonly HouseMaterialPreset[] = Object.freeze(
  Object.values(BUILTIN_WORKSHOP_MATERIAL_PRESETS as Record<string, {
    id: string; label: string; family: string; baseColor: string; pbrAsset?: object;
  }>).map((preset) => Object.freeze({
    id: preset.id,
    label: preset.label,
    family: preset.family,
    color: preset.baseColor,
    scanned: preset.pbrAsset !== undefined && preset.pbrAsset !== null
  }))
);
