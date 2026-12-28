import type { Project } from '../app/Project';
import { PIECES, SOUNDS, type CueId, type MusicId } from './soundConfig';

/** The music that belongs to what is on stage. */
export function musicOf({ mode, preset, village, walls }: Project): MusicId {
  if (mode === 'walls' && !walls.house) return 'keep';
  if (mode !== 'village' && preset.includes('-ruin-')) return 'ruin';
  const family = mode === 'village' ? village.people : preset.split('-')[0] as string;
  return PIECES.find((id) => SOUNDS.music[id].designs.includes(family)) ?? PIECES[0] as MusicId;
}

const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const ROOF = /roof|top|pitch|ridge|gable|dormer|chimney/i;

/** Names whose values differ. */
function changedKeys(a: object, b: object): string[] {
  const [before, after] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !same(before[key], after[key]));
}

function wallCue({ list, paths, terraces }: Project['walls'], { list: before, paths: were, terraces: raised }: Project['walls']): CueId | null {
  if (list.length < before.length || paths.length < were.length || terraces.length < raised.length) return 'remove';
  if (terraces !== raised && !same(terraces, raised)) return 'stone';
  if (paths !== were && !same(paths, were)) return 'gravel';
  if (list === before) return null;
  const features = (walls: Project['walls']['list']): number => walls.reduce((sum, { features: openings }) => sum + openings.length, 0);
  if (list.length === before.length && features(list) !== features(before)) return 'carve';
  return same(list, before) ? null : 'stone';
}

/** What a change of the project sounds like. Undoing one sounds like doing the opposite. Null for what only changes the light or the weather. */
export function cueOf(now: Project, before: Project): CueId | null {
  if (now.mode !== before.mode) return 'raise';
  if (now.mode === 'walls') return wallCue(now.walls, before.walls);
  if (now.mode === 'village') return same(now.village, before.village) ? null : 'raise';
  if (now.preset !== before.preset || now.custom !== before.custom) return 'raise';
  const { frame } = SOUNDS.music[musicOf(now)];
  const [built, had] = [now.edits.extensions, before.edits.extensions];
  if (built.length !== had.length) return built.length > had.length ? 'raise' : 'remove';
  if (!same(built, had) || !same(now.edits.stretches, before.edits.stretches)) return frame;
  if (!same(now.edits.openings, before.edits.openings)) return 'stretch';
  if (!same(now.reshape, before.reshape)) return now.reshape.age === before.reshape.age ? 'roof' : 'brush';
  const changes = changedKeys(before.changes, now.changes);
  if (changes.length === 0) return null;
  if (changes.every((key) => /finish|material|weathering/i.test(key))) return 'brush';
  return changes.every((key) => ROOF.test(key)) ? 'roof' : frame;
}
