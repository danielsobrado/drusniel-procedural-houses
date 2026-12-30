import { expect, test } from 'vitest';
import { normalizeProject, paletteOf, startProject, withPeople, withPreset } from '../../src/app/Project';
import { LAB } from '../../src/config/labConfig';
import { unchosen } from '../../src/kernel/materials/houseMean.js';

test('a scene takes the colours of whoever lives there, unless somebody chose others', () => {
  const start = startProject();
  expect(paletteOf(start)).toBe(LAB.palettes[LAB.peoples.village.palette]);
  expect(paletteOf(withPreset(start, 'frostgard-house-cottage'))).toBe(LAB.palettes[LAB.peoples.frostgard.palette]);
  expect(paletteOf({ ...withPeople(start, 'elenoria'), mode: 'village' })).toBe(LAB.palettes[LAB.peoples.elenoria.palette]);
  expect(paletteOf({ ...start, scene: { ...start.scene, palette: 'forge' } })).toBe(LAB.palettes.forge);
  expect(paletteOf({ ...start, scene: { ...start.scene, palette: 'built' } })).toBeNull();
});

test('a house saved before there were palettes keeps the colours it was saved in', () => {
  const start = startProject();
  const { palette: _, ...old } = start.scene;
  expect(normalizeProject({ ...start, scene: old }).scene.palette).toBe('built');
  expect(normalizeProject({ ...start, scene: { ...old, palette: 'toString' } }).scene.palette).toBe('built');
  expect(normalizeProject(start).scene.palette).toBe('people');
});

test('a palette leaves alone what somebody chose a material for', () => {
  const node = unchosen() as unknown as { value: number; update(frame: object): void };
  const seen = (workshopPresetId?: string): number => {
    node.update({ material: { userData: { workshopPresetId } }, object: {} });
    return node.value;
  };
  expect([seen(), seen('pbr-timber-beam'), seen('dye-ochre-pbr-plaster-lime'), seen('pbr-roof-slate')]).toEqual([1, 1, 0, 0]);
});
