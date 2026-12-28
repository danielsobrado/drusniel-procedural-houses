import type { Control, ControlGroup } from '../ui/controls';
import { formatValue } from '../ui/controls';
import { presetLabel, recipeOf, type Project } from './Project';

/** What of a recipe is its surface. All the rest is its shape. */
const MATERIAL_KEYS = ['finish', 'topStyle', 'materialLibrary', 'materialDefaults', 'materialAreaOverrides', 'weathering'] as const;

const designOf = ({ preset, custom }: Project): string => JSON.stringify([preset, custom]);

/** The house of one project in the materials of another. Everything round it stays. */
export function withMaterialsOf(project: Project, other: Project): Project {
  const changes: Record<string, unknown> = { ...project.changes };
  const given = other.changes as Record<string, unknown>;
  if (designOf(project) === designOf(other)) {
    for (const key of MATERIAL_KEYS) {
      if (given[key] === undefined) delete changes[key];
      else changes[key] = given[key];
    }
    return { ...project, changes };
  }
  // Another design has other surfaces: only what holds for a whole kind can go over.
  const [own, theirs] = [recipeOf(project), recipeOf(other)];
  delete changes.materialAreaOverrides;
  if (own.archetype === theirs.archetype) Object.assign(changes, { finish: theirs.finish, topStyle: theirs.topStyle });
  return {
    ...project,
    changes: {
      ...changes, weathering: theirs.weathering,
      materialLibrary: { ...own.materialLibrary, presets: { ...own.materialLibrary.presets, ...theirs.materialLibrary.presets } },
      materialDefaults: { ...own.materialDefaults, ...theirs.materialDefaults }
    } as Project['changes']
  };
}

/** The house of another project in the materials of this one. */
export function withShapeOf(project: Project, other: Project): Project {
  const { preset, custom, changes, edits, reshape, level } = other;
  return withMaterialsOf({ ...project, preset, custom, changes, edits, reshape, level }, project);
}

export interface Difference {
  readonly label: string;
  readonly a: string;
  readonly b: string;
}

function valueOf(control: Control, project: Project): string {
  const value = control.read(project);
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number') return 'range' in control ? formatValue(value, control.range) : String(value);
  return 'options' in control ? control.options.find(({ id }) => id === value)?.label ?? value : value;
}

const painted = (project: Project): number => Object.keys(recipeOf(project).materialAreaOverrides).length;

/** The settings in which two versions differ, by the names they have in the panels. */
export function differences(a: Project, b: Project, groups: readonly ControlGroup[]): Difference[] {
  const found: Difference[] = [];
  const note = (label: string, one: string, two: string): void => { if (one !== two) found.push({ label, a: one, b: two }); };
  note('Design', presetLabel(a), presetLabel(b));
  for (const { label, controls } of groups) {
    for (const control of controls) note(control.label === label ? label : `${label} · ${control.label}`, valueOf(control, a), valueOf(control, b));
  }
  const parts = ({ edits }: Project): string => `${edits.extensions.length} built on, ${Object.keys(edits.stretches).length} pulled${edits.openings ? `, ${Object.keys(edits.openings).length} windows moved` : ''}`;
  if (JSON.stringify(a.edits) !== JSON.stringify(b.edits)) found.push({ label: 'Parts of the house', a: parts(a), b: parts(b) });
  if (JSON.stringify(recipeOf(a).materialAreaOverrides) !== JSON.stringify(recipeOf(b).materialAreaOverrides)) found.push({ label: 'Surfaces with a material of their own', a: String(painted(a)), b: String(painted(b)) });
  return found;
}
