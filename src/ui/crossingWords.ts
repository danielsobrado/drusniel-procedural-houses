import type { CrossingReason, PathCrossing } from '../library/walls/index';

/** A word or two for the picture, and a sentence for the bar. */
const REASONS: Readonly<Record<CrossingReason, readonly [short: string, long: string]>> = {
  slant: ['Too slanted', 'The path runs along the wall here. Cross it more squarely for a gate.'],
  wide: ['Too wide', 'The gate would be too wide. Cross more squarely, or take a narrower path.'],
  end: ['Too near the end', 'Too little wall is left beside a gate here.'],
  height: ['Wall too low', 'The wall is too low here for a gate.'],
  taken: ['Opening in the way', 'Another opening is in the way. Move it, or the path.'],
  touch: ['Does not go through', 'The path touches the wall. Draw it through to the other side for a gate.']
};

const numbered = (id: string): string => id.replace(/^path-/u, 'path ');

/** What is written beside the mark. Only a refusal needs words there. */
export const crossingNote = ({ reason }: PathCrossing): string => (reason ? REASONS[reason][0] : '');

/** Where a gate comes from, or why there is none. */
export function crossingWords({ state, reason, path }: PathCrossing): string {
  if (reason) return REASONS[reason][1];
  if (state === 'open') return `Cut by ${numbered(path)}. It moves with the path.`;
  if (state === 'pinned') return `Kept from ${numbered(path)}. It stays when the path goes.`;
  if (state === 'shut') return `Walled up. ${numbered(path).replace(/^p/u, 'P')} ends at the wall.`;
  return `${numbered(path).replace(/^p/u, 'P')} goes through an opening that was there.`;
}
