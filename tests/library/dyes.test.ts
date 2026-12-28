import { describe, expect, it } from 'vitest';
import { dye, dyeOf, dyesOf } from '../../src/app/dyes';
import { normalizeProject, recipeOf, startProject } from '../../src/app/Project';
import { paintFace, type Surface } from '../../src/app/surfaces';
import { LAB } from '../../src/config/labConfig';

const wall: Surface = { id: 'structure-upper-back:mortar', label: 'Back wall · walls', family: 'mortar', preset: null } as Surface;

describe('colours of a people', () => {
  it('has seven for each, named apart', () => {
    for (const dyes of Object.values(LAB.dyes)) {
      expect(dyes).toHaveLength(7);
      expect(new Set(dyes.map(({ id }) => id)).size).toBe(7);
      for (const { id, color } of dyes) expect(`${id} ${color}`).toMatch(/^[a-z]+ #[0-9a-f]{6}$/u);
    }
    expect(dyesOf('grukmar-orc-house-round')[0]!.id).toBe('blood');
    expect(dyesOf('house-cottage')).toBe(LAB.dyes.house);
  });
  it('colours a face and keeps what is under the colour', () => {
    const once = dye(startProject(), [wall], wall, 'rose', 'face');
    const preset = recipeOf(once).materialAreaOverrides[wall.id]!;
    const twice = dye(once, [wall], { ...wall, preset }, 'sky', 'face');
    expect(dyeOf({ preset })).toBe('rose');
    expect(recipeOf(twice).materialAreaOverrides[wall.id]).toBe(preset.replace('rose', 'sky'));
    expect(recipeOf(paintFace(twice, wall, null)).materialAreaOverrides[wall.id] ?? null).toBeNull();
  });
  it('colours all of a kind, and lasts in a file', () => {
    const all = dye(startProject(), [wall], wall, 'sage', 'all');
    const again = normalizeProject(JSON.parse(JSON.stringify(all)));
    expect(recipeOf(again).materialDefaults.walls).toMatch(/^dye-sage-/u);
  });
  it('dyes the own material of a region', () => {
    const project = startProject('grukmar-orc-house-longhouse');
    const [id, preset] = Object.entries(recipeOf(project).materialAreaOverrides).find(([name]) => name.endsWith(':trim'))!;
    const dyed = dye(project, [], { id, label: '', family: 'stone', preset } as Surface, 'blood', 'face');
    expect(recipeOf(dyed).materialAreaOverrides[id]).toBe(`dye-blood-${preset}`);
  });
});
