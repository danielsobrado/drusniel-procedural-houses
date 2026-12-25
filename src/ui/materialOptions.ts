import { houseTextureUrl } from '../kernel/assets/assetUrl.js';
import type { HouseRecipe } from '../library/index';
import { HOUSE_MATERIAL_PRESETS } from '../library/presets';
import type { Option } from './controls';

/** Chip colours for materials that are drawn in code and so carry no colour of their own. */
const DRAWN: Readonly<Record<string, string>> = {
  'proc-weathered-ashlar': '#96918a', 'proc-mossy-fortress': '#6d7358', 'proc-chiseled-limestone': '#c9c0a6', 'proc-stone-block': '#8e8a84',
  'proc-rubble': '#948b7c', 'proc-granite': '#7b7a7c', 'proc-plaster': '#d6cdb8', 'proc-slate-shingle': '#4d5762', 'proc-roof-tile': '#a5573a',
  'proc-shingle': '#7a5f45', 'proc-thatch': '#b0935a', 'proc-timber': '#6d4a30', 'proc-plank': '#8a6644', 'proc-iron': '#46484c', 'proc-bronze': '#8a6a3c',
  'pbr-dressed-stone': '#a09a90', 'pbr-granite': '#83817f', 'pbr-basalt': '#4c4f55', 'pbr-iron': '#55585d',
  'gods-end-stone': '#8d8a80', 'gods-end-dark-stone': '#4f5050', 'gods-end-plaster': '#cfc3a8', 'gods-end-wood': '#5f4632', 'gods-end-planks': '#7a5c40',
  'gods-end-deck': '#6d553e', 'gods-end-roof-tiles': '#96553c', 'gods-end-roof-slate': '#525a60', 'gods-end-window': '#3c4b52'
};

/** The scanned set of a material, from its id: `pbr-roof-slate` is `roof-slate`. */
const FOLDERS: Readonly<Record<string, string>> = {
  'pbr-cave-rock': 'locations/cave-rock', 'pbr-oak-planks': 'locations/planks'
};

function swatch(id: string, color: string, scanned: boolean): string {
  if (!scanned) return DRAWN[id] ?? color;
  const picture = FOLDERS[id] ?? `settlement/${id.replace(/^pbr-/, '')}`;
  return `${color} url('${houseTextureUrl(`${picture}-color.webp`)}') center / 220% ; background-blend-mode: multiply`;
}

const ALL = HOUSE_MATERIAL_PRESETS.map(({ id, label, family, color, scanned }) => ({
  id,
  label: label.replace(/^(PBR|Procedural|Proc|God.s End) · /u, ''),
  family,
  swatch: swatch(id, color, scanned)
}));

/** Stone and rendered walls take each other's materials. */
const WALLS = new Set(['walls', 'stone', 'mortar']);

/** Materials that suit a free-standing wall. */
export const STONE_MATERIALS: readonly Option[] = ALL.filter(({ family }) => family === 'stone' || family === 'walls').map(({ id, label, swatch: picture }) => ({ id, label, swatch: picture }));

/** What a family can be given, the recipe's own materials first. */
export function materialOptions(family: string, recipe: HouseRecipe): Option[] {
  const fits = (other: string): boolean => (WALLS.has(family) ? WALLS.has(other) : other === family);
  const own = Object.values(recipe.materialLibrary.presets as Record<string, { id: string; label: string; family: string; baseColor: string }>)
    .filter((preset) => fits(preset.family) && !ALL.some(({ id }) => id === preset.id))
    .map(({ id, label, baseColor }) => ({ id, label, swatch: baseColor }));
  return [...own, ...ALL.filter((preset) => fits(preset.family))];
}
