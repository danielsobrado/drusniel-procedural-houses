import type { HouseRecipe } from '../library/index';

interface Shape {
  readonly kind?: string;
  readonly elevation?: number;
  readonly openings?: readonly { readonly role?: string; readonly bottom?: number }[];
}

/** Whether a body of the house has an archway without a door at the ground, through which the street sees its room. */
export function hasOpenArch({ composition, edits }: HouseRecipe): boolean {
  if (edits?.cuts?.some(({ kind }) => kind === 'arch')) return true;
  const shapes = (composition as { readonly primitives?: readonly Shape[] } | undefined)?.primitives ?? [];
  return shapes.some(({ kind, elevation = 0, openings = [] }) =>
    kind === 'curved-volume' && elevation < 0.2 && openings.some(({ role, bottom = 0 }) => role === 'arch' && bottom < 0.08));
}
