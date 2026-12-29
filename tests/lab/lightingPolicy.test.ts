import { expect, test, vi } from 'vitest';
import { initialProfile, profiles, resolveLighting, selectLighting } from '../../src/engine/lighting/LightingPolicy';
import { UiPreferences } from '../../src/app/UiPreferences';
import { roomTexels } from '../../src/engine/lighting/roomTexels';

test('saved lighting stays on the device, preserves other preferences and tolerates malformed values', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key), setItem: (key: string, value: string) => store.set(key, value) }
  });
  try {
    const prefs = new UiPreferences();
    prefs.remember('house-cottage');
    for (const profile of profiles) {
      prefs.setLighting(profile);
      const next = new UiPreferences();
      expect(next.lighting).toBe(profile);
      expect(next.recent).toEqual(['house-cottage']);
    }
    for (const key of store.keys()) store.set(key, JSON.stringify({ lighting: 'unknown' }));
    expect(new UiPreferences().lighting).toBe(initialProfile);
  } finally {
    vi.unstubAllGlobals();
    selectLighting(initialProfile);
  }
});

test('profile resolution reflects the actual renderer and keeps comparisons isolated', () => {
  expect(profiles.map((profile) => resolveLighting(profile, true).bake)).toEqual(['legacy', 'visible', 'transport', 'transport', 'transport']);
  expect(profiles.map((profile) => resolveLighting(profile, false).bake)).toEqual(['legacy', 'visible', 'visible', 'visible', 'visible']);
  expect(resolveLighting('high', true).contact).toBe(true);
  expect(resolveLighting('ultra', true, '', 'unavailable')).toMatchObject({ effective: 'balanced', contact: false });
  expect(resolveLighting('high', true, 'voxel')).toMatchObject({ bake: 'visible', contact: false });
  expect(resolveLighting('high', true, 'ssr').contact).toBe(false);
});

test('packed texture keeps ID zero empty and starts a new row at ID 128', () => {
  const packed = roomTexels(new Float32Array(128 * 3).fill(1));
  expect(packed.length).toBe(1024);
  expect(packed[3]).toBe(0);
  expect(packed[515]).toBe(15360);
  expect(() => roomTexels(new Float32Array([0, NaN, 0]))).toThrow();
});
