import { withHouseMaterial, type HousePart } from '../library/index';
import { baseRecipe, recipeOf, type Project } from './Project';
import { partsOf, WHOLE } from './resize';

/** A wall, a roof or a piece of joinery that can be pointed at, and the material it has. */
export interface Surface extends NonNullable<HousePart['region']> {
  readonly preset: string | null;
}

/** `face` is the surface alone, `all` every surface of its kind in the house. */
export type PaintScope = 'face' | 'all';

const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Every surface of a house once, by the name of its owner. */
export function surfacesOf(parts: readonly HousePart[]): Surface[] {
  const found = new Map<string, Surface>();
  for (const { region, preset } of parts) if (region && !found.has(region.id)) found.set(region.id, { ...region, preset });
  return [...found.values()].sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'en', { numeric: true }));
}

/** Whose surface it is and what it is: "Wing 1 · Roof". */
export function titleOf({ label }: Pick<Surface, 'label'>): string {
  const names = label.split(' · ');
  const kind = names.length > 1 ? names.pop() as string : '';
  const owner = names.join(' · ');
  if (kind === '') return upper(owner);
  const [, whose = '', what = ''] = /^(?:(.*) )?(\S+)$/u.exec(owner) ?? [];
  // "Wing 1 roof · roof" and "Upper storey woodwork · wood" say it twice, "back wall · walls" too.
  if (what.toLowerCase().startsWith(kind) || kind.startsWith(what.toLowerCase())) return what.toLowerCase() === 'wall' ? upper(owner) : whose ? `${upper(whose)} · ${upper(what)}` : upper(what);
  return `${upper(owner)} · ${upper(kind)}`;
}

/** The part with grips that a surface belongs to. Null when nothing there can be pulled. */
export function partOf(project: Project, { id }: Pick<Surface, 'id'>): string | null {
  const component = id.slice(0, id.lastIndexOf(':'));
  const owners = partsOf(project).parts.filter(({ id: part }) => component === part || component.startsWith(`${part}-`));
  const [nearest] = owners.sort((a, b) => b.id.length - a.id.length);
  return nearest?.id ?? (recipeOf(project).composition.primitives.length > 0 ? null : WHOLE);
}

type Overrides = Record<string, string | null>;
const designed = (project: Project): Project => ({ ...project, changes: {} });
const overridesOf = (project: Project): Overrides => ({ ...recipeOf(project).materialAreaOverrides });

/** Whether somebody gave this surface a material of its own, over what the design or its kind has. */
export function isPainted(project: Project, { id }: Pick<Surface, 'id'>): boolean {
  return (overridesOf(project)[id] ?? null) !== (overridesOf(designed(project))[id] ?? null);
}

function restore(overrides: Overrides, given: Overrides, id: string): void {
  if (given[id]) overrides[id] = given[id];
  else delete overrides[id];
}

/** Gives one surface a material, or with null what it had by itself. */
export function paintFace(project: Project, { id }: Pick<Surface, 'id'>, material: string | null): Project {
  const overrides = overridesOf(project);
  if (material) overrides[id] = material;
  else restore(overrides, overridesOf(designed(project)), id);
  return { ...project, changes: { ...project.changes, materialAreaOverrides: overrides } };
}

/** The families that are one kind of thing to whoever looks at a house. */
const kindOf = (family: string): string => (family === 'mortar' ? 'walls' : family);

/** Gives every surface of a kind the same material, also those that had one of their own, or with null what they had by design. */
export function paintAll(project: Project, surfaces: readonly Surface[], family: string, material: string | null): Project {
  const kind = kindOf(family);
  const overrides = overridesOf(project);
  const given = overridesOf(designed(project));
  for (const { id, family: own } of surfaces) {
    if (kindOf(own) !== kind) continue;
    // What a design painted by itself does not follow the kind, so it is told as well.
    if (material && given[id]) overrides[id] = material;
    else restore(overrides, given, id);
  }
  const { materialDefaults: base, materialLibrary: designedOf } = baseRecipe(project);
  const brought = project.changes.materialLibrary?.presets;
  const materialLibrary = brought ? { ...designedOf, presets: { ...designedOf.presets, ...brought } } : designedOf;
  // A recipe forgets materials that nothing uses. The design still has them.
  const { materialDefaults } = withHouseMaterial({ ...recipeOf(project), materialLibrary }, kind, material ?? base[kind] ?? null);
  // Rendered walls and their mortar may have been designed apart.
  const defaults = !material && kind === 'walls' ? { ...materialDefaults, ...(base.mortar ? { mortar: base.mortar } : {}) } : materialDefaults;
  return { ...project, changes: { ...project.changes, materialDefaults: defaults, materialAreaOverrides: overrides } };
}

const ALL_OF: Readonly<Record<string, string>> = { walls: 'All walls', stone: 'All stonework', roof: 'All roofs', wood: 'All timber', metal: 'All ironwork', foliage: 'All plants', recess: 'All panes' };
export const allOf = (family: string): string => ALL_OF[kindOf(family)] ?? 'All of these';
