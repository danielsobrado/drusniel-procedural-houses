import { expect, test } from 'vitest';
import { LAB } from '../../src/config/labConfig';
import { normalizeProject, recipeOf, startProject, withPeople, withPreset } from '../../src/app/Project';
import { matchPresets } from '../../src/app/peoples';
import { createShareLink, readShareLink } from '../../src/app/ShareLink';

test('a link brings the same project back', async () => {
  const project = { ...withPreset(startProject(), 'lumeshire-house-cottage'), changes: { seed: 5, weathering: 0.7 }, reshape: { roofRise: 1.3, roofOverhang: 1, roofSweep: 1, roofSag: 1, age: 0.2 } };
  const link = await createShareLink('https://example.test/lab/', project);
  expect(link.length).toBeLessThan(1200);
  const back = await readShareLink(new URL(link).hash);
  expect(back).toEqual(project);
  expect(recipeOf(back as typeof project)).toEqual(recipeOf(project));
});

test('a damaged project falls back piece by piece', () => {
  const project = normalizeProject({ preset: 'nothing', scene: { time: 'teatime', fog: 90, snow: 'much' }, village: { houses: 9000, people: 'nobody' } });
  expect(project.preset).toBe(LAB.app.startPreset);
  expect(project.scene.time).toBe('morning');
  expect(project.scene.fog).toBe(1);
  expect(project.scene.snow).toBe(0);
  expect(project.village.houses).toBe(40);
  expect(() => normalizeProject('house')).toThrow();
});

test('every people finds its houses, its centre and its props', () => {
  for (const people of Object.values(LAB.peoples)) {
    for (const pattern of [...people.houses, ...people.centre, ...people.props]) {
      expect(matchPresets([pattern]), `${people.label}: ${pattern}`).not.toHaveLength(0);
    }
  }
});

test('snow comes with the cold land and leaves with it, unless it was set by hand', () => {
  const cold = withPreset(startProject(), 'frostgard-inn-tavern');
  expect(cold.scene.snow).toBe(LAB.peoples.frostgard.climate?.snow);
  expect(withPreset(cold, 'zuraldi-inn-tavern').scene.snow).toBe(0);
  expect(withPreset({ ...cold, scene: { ...cold.scene, snow: 0.2 } }, 'zuraldi-inn-tavern').scene.snow).toBe(0.2);
  expect(withPeople(startProject(), 'frostgard').scene).toMatchObject({ ground: 'dirt', ...LAB.peoples.frostgard.climate });
});
