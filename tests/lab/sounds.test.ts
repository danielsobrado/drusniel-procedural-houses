import { expect, test } from 'vitest';
import { cueOf, musicOf } from '../../src/audio/cues';
import { CUES, PIECES, SOUNDS, cueFiles, musicFile } from '../../src/audio/soundConfig';
import { startProject, withPeople, withPreset, type Project } from '../../src/app/Project';
import { withPartAction } from '../../src/app/partActions';
import { LAB, type PeopleId } from '../../src/config/labConfig';
import { HOUSE_PRESETS } from '../../src/library/presets';

const cottage = startProject('house-cottage');
const keep = startProject('castle-keep');
const walls: Project = { ...cottage, mode: 'walls' };

const files = import.meta.glob('../../public/audio/**/*.mp3', { query: '?url' });

test('every recording that is named is there', () => {
  const missing = [...CUES.flatMap(cueFiles), ...PIECES.map(musicFile)].filter((file) => !(`../../public/${file}` in files));
  expect(missing).toEqual([]);
  expect(CUES.filter((id) => cueFiles(id).length === 0)).toEqual([]);
});

test('the music follows the people and the kind of building', () => {
  expect(musicOf(cottage)).toBe('hearth');
  expect(musicOf(keep)).toBe('keep');
  expect(musicOf(startProject('frostgard-inn-tavern'))).toBe('north');
  expect(musicOf(withPeople({ ...cottage, mode: 'village' }, 'stonehold'))).toBe('hold');
  expect(musicOf(startProject('zuraldi-ruin-house'))).toBe('ruin');
  expect(musicOf({ ...walls, walls: { ...walls.walls, house: false } })).toBe('keep');
});

test('what the music names exists, and only once', () => {
  const families = new Set([...HOUSE_PRESETS.map(({ id }) => id.split('-')[0]), ...Object.keys(LAB.peoples) as PeopleId[]]);
  const named = PIECES.flatMap((id) => SOUNDS.music[id].designs);
  expect(named.filter((name) => !families.has(name))).toEqual([]);
  expect(new Set(named).size).toBe(named.length);
});

test('a change sounds like the work it is', () => {
  expect(cueOf(withPreset(cottage, 'house-smithy'), cottage)).toBe('raise');
  const { project: built } = withPartAction(cottage, null, 'wing');
  expect(cueOf(built, cottage)).toBe('raise');
  expect(cueOf(cottage, built)).toBe('remove');
  const wide = (project: Project): Project => ({ ...project, edits: { ...project.edits, stretches: { house: { right: 1 } } } });
  expect(cueOf(wide(cottage), cottage)).toBe('timber');
  expect(cueOf(wide(keep), keep)).toBe('stone');
  expect(cueOf({ ...cottage, reshape: { ...cottage.reshape, roofRise: 1.2 } }, cottage)).toBe('roof');
  expect(cueOf({ ...cottage, reshape: { ...cottage.reshape, age: 0.5 } }, cottage)).toBe('brush');
  expect(cueOf({ ...cottage, changes: { ...cottage.changes, finish: 'rose' } }, cottage)).toBe('brush');
});

test('walls and paths have sounds of their own', () => {
  const [wall] = walls.walls.list;
  const having = (list: Project['walls']['list']): Project => ({ ...walls, walls: { ...walls.walls, list } });
  expect(cueOf(having([]), walls)).toBe('remove');
  expect(cueOf(walls, having([]))).toBe('stone');
  expect(cueOf(having([{ ...wall!, features: [] }, ...walls.walls.list.slice(1)]), walls)).toBe('carve');
  const [path] = [{ id: 'path-1', width: 1, line: wall!.path, shut: [], pinned: [] }];
  expect(cueOf({ ...walls, walls: { ...walls.walls, paths: [...walls.walls.paths, path] } }, walls)).toBe('gravel');
});

test('light, weather and what is the same make no sound', () => {
  expect(cueOf({ ...cottage, scene: { ...cottage.scene, snow: 1 } }, cottage)).toBeNull();
  expect(cueOf(structuredClone(cottage), cottage)).toBeNull();
});
