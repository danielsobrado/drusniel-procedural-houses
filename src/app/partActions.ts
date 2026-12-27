import { addExtension, raiseExtension, removeExtension, standOnPosts, turnExtension } from '../library/index';
import type { PartAction } from '../ui/PartBar';
import { plainRecipe, type Project } from './Project';
import { partsOf } from './resize';

export interface PartActionResult {
  /** The same project when there was no room. */
  readonly project: Project;
  /** The part that has the grips now. */
  readonly part: string | null;
  /** What stood in the way. */
  readonly message: string | null;
}

/** Builds on to the house of a project, or changes what was built on. */
export function withPartAction(project: Project, selected: string | null, action: PartAction): PartActionResult {
  const recipe = plainRecipe(project);
  const { edits } = project;
  if (action === 'wing' || action === 'lean-to' || action === 'porch') {
    // Against the building in hand; beside a wing, against the one that wing stands at.
    const host = edits.extensions.find(({ id }) => id === selected)?.host;
    const { parts } = partsOf(project);
    const building = host ?? (parts.some(({ id, kind }) => id === selected && kind === 'house') && recipe.composition.primitives.length > 0 ? selected ?? undefined : undefined);
    const tried = addExtension(recipe, edits, action === 'porch' ? 'wing' : action, undefined, building, action === 'porch');
    return tried.id ? { project: { ...project, edits: tried.edits }, part: tried.id, message: tried.conflict } : { project, part: null, message: tried.conflict };
  }
  if (!selected || !edits.extensions.some(({ id }) => id === selected)) return { project, part: null, message: 'Only a wing or a lean-to can be taken away.' };
  if (action === 'remove') return { project: { ...project, edits: removeExtension(edits, selected) }, part: null, message: null };
  const tried = { turn: turnExtension, raise: raiseExtension, posts: standOnPosts }[action](recipe, edits, selected);
  return { project: tried.edits === edits || JSON.stringify(tried.edits) === JSON.stringify(edits) ? project : { ...project, edits: tried.edits }, part: selected, message: tried.conflict };
}
