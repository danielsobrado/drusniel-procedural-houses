import { editableParts, NO_EDITS } from '../library/index';
import { hostsOf, volumesOf } from '../library/extend/hosts';
import { contextOf } from '../library/interior/interiorConfig';
import { createHouseRecipe, HOUSE_PRESETS } from '../library/presets';

/** What the library can be searched by, besides words. */
export interface DesignTags {
  /** What it is for, or an empty text when nothing says. */
  readonly use: string;
  /** Storeys of its tallest building, or 0 for what has none. */
  readonly storeys: number;
  /** Its walls and roof can be pulled. */
  readonly pull: boolean;
  /** Wings and lean-tos can be built on to it. */
  readonly build: boolean;
}

/** Worked out by `npm run generate:tags` and kept in library.generated.json: at start there is no time for it. */
export function designTags(): Record<string, DesignTags> {
  return Object.fromEntries(HOUSE_PRESETS.map(({ id, kind }) => {
    const recipe = createHouseRecipe(id);
    const { hosts } = hostsOf(recipe);
    const { parts, reason } = editableParts(recipe, NO_EDITS);
    const levels = volumesOf(recipe).filter((volume) => volume.kind === 'curved-volume' && volume.interior !== 'none').map((volume) => volume.levels ?? 1);
    return [id, {
      use: /ruin/u.test(id) ? 'ruin' : id.includes('-post-') ? 'post' : contextOf(id)?.use ?? '',
      storeys: Math.max(0, ...hosts.map(({ tops }) => tops.length), ...levels),
      pull: kind === 'archetype' || parts.some(({ grips }) => grips.length > 0),
      build: reason === null
    }];
  }));
}
