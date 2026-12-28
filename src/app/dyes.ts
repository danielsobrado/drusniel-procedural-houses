import { LAB, type Dye } from '../config/labConfig';
import { BUILTIN_WORKSHOP_MATERIAL_PRESETS } from '../kernel/workshop/ProceduralWorkshopMaterialConfig.js';
import { recipeOf, type Project } from './Project';
import { paintAll, paintFace, type PaintScope, type Surface } from './surfaces';

/** What a surface is made of when its design names nothing: a grain to lay the colour over. */
const GRAIN: Readonly<Record<string, string>> = { walls: 'pbr-plaster-lime', mortar: 'pbr-plaster-lime', stone: 'pbr-dressed-stone', roof: 'pbr-roof-clay', wood: 'pbr-timber-beam', metal: 'pbr-iron' };
/** A dyed material is named by its colour and by what was dyed. */
const DYED = /^dye-([a-z]+)-(.+)$/u;

type Preset = { readonly id: string; readonly label: string; readonly family: string; readonly baseColor: string; readonly tint: string };

/** The colours a people paints with. Where nobody's are known, those of the villages. */
export function dyesOf(preset: string): readonly Dye[] {
  const { dyes } = LAB;
  return Object.entries(dyes).find(([people]) => preset.startsWith(people))?.[1] ?? dyes.house!;
}

/** Whether a surface can be given a colour. Panes, plants and light cannot. */
export const canBeDyed = ({ family }: Pick<Surface, 'family'>): boolean => family in GRAIN;

/** The colour a surface was given, by its id. */
export const dyeOf = ({ preset }: Pick<Surface, 'preset'>): string | null => (preset && DYED.exec(preset)?.[1]) || null;

/** What a material was before it was dyed. */
const undyed = (id: string): string => DYED.exec(id)?.[2] ?? id;

/** The materials that every recipe may use without bringing them. */
const BUILT_IN = BUILTIN_WORKSHOP_MATERIAL_PRESETS as unknown as Readonly<Record<string, Preset>>;

/** Gives a surface, or everything of its kind, a colour. The stone, the boards or the tiles under it stay what they are. */
export function dye(project: Project, surfaces: readonly Surface[], surface: Surface, id: string, scope: PaintScope): Project {
  const colour = dyesOf(project.preset).find((one) => one.id === id);
  if (!colour || !canBeDyed(surface)) return project;
  const recipe = recipeOf(project);
  const own = recipe.materialLibrary.presets as Readonly<Record<string, Preset>>;
  const under = surface.preset ?? GRAIN[surface.family]!;
  // A colour that was only tried on is gone from the recipe again; what it lay on is not.
  const known = [under, undyed(under)].map((name) => own[name] ?? BUILT_IN[name]).find(Boolean);
  if (!known) return project;
  const dyed: Preset = { ...known, id: `dye-${id}-${undyed(under)}`.slice(0, 64), label: colour.label, baseColor: colour.color, tint: '#ffffff' };
  const { materialLibrary } = recipe;
  const stocked: Project = { ...project, changes: { ...project.changes, materialLibrary: { ...materialLibrary, presets: { ...designed(project), ...own, [dyed.id]: dyed } } } };
  return scope === 'face' ? paintFace(stocked, surface, dyed.id) : paintAll(stocked, surfaces, surface.family, dyed.id);
}

/** What the design itself is made of, so that it can be had back. */
const designed = (project: Project): Readonly<Record<string, object>> => recipeOf({ ...project, changes: {} }).materialLibrary.presets;
