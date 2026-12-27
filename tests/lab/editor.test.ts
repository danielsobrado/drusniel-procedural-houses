import { afterEach, expect, test, vi } from 'vitest';
import { differences, withMaterialsOf, withShapeOf } from '../../src/app/compare';
import { designTags } from '../../src/app/libraryTags';
import { recipeOf, startProject, withPreset, type Project } from '../../src/app/Project';
import { ProjectStore } from '../../src/app/ProjectStore';
import { createShareLink, readShareLink } from '../../src/app/ShareLink';
import { paintFace } from '../../src/app/surfaces';
import { LAB } from '../../src/config/labConfig';
import tags from '../../src/config/library.generated.json';
import { generateHouse } from '../../src/library/index';
import { HOUSE_PRESETS } from '../../src/library/presets';
import { controlGroups } from '../../src/ui/parameters';
import { shuffled } from '../../src/ui/controls';

const start = startProject('house-cottage');
const groups = (project: Project) => controlGroups(project, null);

afterEach(() => vi.unstubAllGlobals());

test('the tags of the library are those of its designs (npm run generate:tags)', () => {
  expect(designTags()).toEqual(tags);
  expect(Object.keys(tags)).toEqual(HOUSE_PRESETS.map(({ id }) => id));
});

test('varying keeps what is locked, and says both', () => {
  const look = groups(start).filter(({ tab }) => tab === 'look');
  const { project, varied, kept } = shuffled(start, look, new Set(['variation']), () => 0.9);
  expect(kept).toEqual(['Variation']);
  expect(varied).toContain('Finish');
  expect(recipeOf(project).seed).toBe(recipeOf(start).seed);
  expect(project).not.toEqual(start);
  const all = shuffled(start, look, new Set(look.map(({ id }) => id)), () => 0.9);
  expect(all.varied).toEqual([]);
  expect(all.project).toBe(start);
});

test('one version takes the shape or the materials of the other, and nothing else', () => {
  const a: Project = { ...start, changes: { ...start.changes, width: 12, finish: 'rose', weathering: 0.8 } };
  const b: Project = { ...start, changes: { ...start.changes, depth: 8, topStyle: 'slate' } };
  const [ra, rb] = [recipeOf(a), recipeOf(b)];
  expect(recipeOf(withMaterialsOf(b, a))).toMatchObject({ width: rb.width, depth: 8, finish: 'rose', topStyle: ra.topStyle, weathering: 0.8 });
  expect(recipeOf(withShapeOf(b, a))).toMatchObject({ width: 12, depth: ra.depth, finish: rb.finish, topStyle: 'slate', weathering: rb.weathering });
  expect(withMaterialsOf(a, a).changes).toEqual(a.changes);
});

test('materials go over to any other design, and it can still be built', () => {
  const painted = paintFace({ ...start, changes: { ...start.changes, materialDefaults: { ...recipeOf(start).materialDefaults, roof: 'pbr-roof-slate' } } }, { id: 'house:walls' }, null);
  for (const id of ['frostgard-inn-tavern', 'elenoria-house-round', 'zuraldi-house-cottage', 'house-tavern']) {
    const next = withPreset(start, id);
    const dressed = withMaterialsOf(next, painted);
    expect(dressed.preset).toBe(next.preset);
    expect(recipeOf(dressed).materialDefaults.roof).toBe('pbr-roof-slate');
    expect(generateHouse(recipeOf(dressed)).stats.triangles).toBeGreaterThan(100);
    expect(withShapeOf(painted, next).preset).toBe(next.preset);
  }
});

test('two versions differ in what was changed, by the names in the panels', () => {
  expect(differences(start, start, groups(start))).toEqual([]);
  const other: Project = { ...start, changes: { ...start.changes, width: 12 }, scene: { ...start.scene, snow: 0.5 }, edits: { ...start.edits, extensions: [{ id: 'wing-1', kind: 'wing', host: 'house', side: 'back', at: 0, width: 3, depth: 3, rise: 1, storeys: 1, height: 2 }] } };
  const labels = differences(start, other, groups(start)).map(({ label }) => label);
  expect(labels).toEqual(expect.arrayContaining(['Walls · Width', 'Weather · Snow', 'Parts of the house']));
  expect(labels).toHaveLength(3);
});

test('a link holds as much as it may and not a letter more', async () => {
  const limit = LAB.limits.shareLink;
  let seed = 1;
  const noise = (length: number): string => Array.from({ length }, () => String.fromCharCode(33 + ((seed = (seed * 48271) % 2147483647) % 90))).join('');
  const page = 'https://example.test/';
  const text = noise(40_000);
  const withNote = (length: number): Project => ({ ...start, changes: { ...start.changes, note: text.slice(0, length) } as Project['changes'] });
  let [low, high] = [0, text.length];
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (await createShareLink(page, withNote(middle)).then(() => true, () => false)) low = middle;
    else high = middle;
  }
  const longest = await createShareLink(page, withNote(low));
  const data = longest.slice(longest.indexOf('=') + 1).length;
  expect(data).toBeLessThanOrEqual(limit);
  expect(data).toBeGreaterThan(limit - 8);
  expect((await readShareLink(new URL(longest).hash))?.preset).toBe(start.preset);
  await expect(createShareLink(page, withNote(high))).rejects.toThrow('Save the project as a file instead');
});

function storage(kept: Record<string, string>) {
  const box = {
    error: null as Error | null,
    getItem: (key: string) => kept[key] ?? null,
    setItem: (key: string, value: string) => {
      if (box.error) throw box.error;
      kept[key] = value;
    }
  };
  vi.stubGlobal('window', { localStorage: box });
  return box;
}

test('a browser that keeps nothing is told of once, and again when it is over', () => {
  const box = storage({});
  const store = new ProjectStore(start);
  const heard: unknown[] = [];
  store.onTrouble = (trouble) => heard.push(trouble);
  const step = (width: number): void => store.update({ ...start, changes: { width } });
  step(10);
  box.error = Object.assign(new Error('no room'), { name: 'QuotaExceededError' });
  step(11);
  step(12);
  box.error = null;
  step(13);
  box.error = new Error('not allowed');
  step(14);
  expect(heard).toEqual(['full', null, 'refused']);
  expect(recipeOf(store.project).width).toBe(14);
});

test('a project that cannot be read is put aside, not written over', () => {
  const kept: Record<string, string> = { [LAB.app.storageKey]: '{"preset": "hou' };
  storage(kept);
  expect(ProjectStore.stored()).toMatchObject({ damaged: true, project: { preset: LAB.app.startPreset } });
  expect(Object.entries(kept)).toContainEqual([`${LAB.app.storageKey}.damaged`, '{"preset": "hou']);
  expect(ProjectStore.stored().damaged).toBe(true);
  delete kept[LAB.app.storageKey];
  expect(ProjectStore.stored().damaged).toBe(false);
});
