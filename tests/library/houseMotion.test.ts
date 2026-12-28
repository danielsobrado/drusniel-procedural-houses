import { describe, expect, it } from 'vitest';
import { frameOf } from '../../src/engine/sketchFrame';
import { generateHouse } from '../../src/library/index';
import { withPieces } from '../../src/library/housePieces';
import { createHouseRecipe } from '../../src/library/presets';
import { createHouseObject } from '../../src/library/three/index';
import { assembling, assemblyWay, buildsWithFrame } from '../../src/library/three/houseMotion';
import type { PartStones } from '../../src/library/walls/stones';

const barn = createHouseRecipe('house-barn');
const mesh = withPieces(generateHouse(barn));

describe('a house that goes up', () => {
  it('is built by each people in its own way', () => {
    const wayOf = (id: string) => assemblyWay(createHouseRecipe(id));
    expect(wayOf('grukmar-orc-house-longhouse').sweep).toBe('round');
    expect(wayOf('elenoria-house-double').sweep).toBe('out');
    expect(wayOf('umbrakor-house-double').from).toBeLessThan(0);
    expect(['house-cottage', 'contia-house-double', 'grukmar-goblin-house-longhouse', 'umbrakor-house-double', 'tower'].map((id) => buildsWithFrame(createHouseRecipe(id)))).toEqual([true, true, true, false, false]);
  });

  it('raises its frame before its walls, and its walls before its tiles', () => {
    const way = assemblyWay(barn);
    const first = (slot: 'wood' | 'stone' | 'roof'): number => {
      const { stones } = mesh.parts.find((part) => part.slot === slot) as { stones: PartStones };
      return Math.min(...assembling({ slot, stones }, way, mesh.bounds, () => 0).wait);
    };
    expect(first('wood')).toBeLessThan(first('stone'));
    expect(first('stone')).toBeLessThan(first('roof'));
  });

  it('lets a tall piece grow from its foot', () => {
    const stones: PartStones = { of: new Uint16Array(0), centres: Float32Array.of(0, 2, 0, 1, 1, 0), heights: Float32Array.of(4, 0.2) };
    const { centres, from } = assembling({ slot: 'wood', stones }, assemblyWay(barn), mesh.bounds, () => 0);
    expect([...centres]).toEqual([0, 0, 0, 1, 1, 0]);
    expect(from[3]).toBeLessThan(0);
    expect(from[7]).toBeGreaterThan(0);
  });

  it('is heard, and comes to rest', () => {
    const { motion, dispose } = createHouseObject(barn, [mesh], { moving: true });
    let heard = 0;
    for (let i = 0; i < 200 && motion?.moving; i += 1) heard += Object.values(motion.advance(0.02).knocks).reduce((sum, count) => sum + count, 0);
    expect(heard).toBeGreaterThan(100);
    expect(motion?.moving).toBe(false);
    dispose();
  });

  it('moves only what has to when it changes', () => {
    const before = createHouseObject(barn, [mesh], { moving: true });
    before.motion?.advance(10);
    const same = createHouseObject(barn, [mesh], { moving: before });
    const knocks = same.motion?.advance(10).knocks ?? {};
    expect(Object.values(knocks).reduce((sum, count) => sum + count, 0)).toBeLessThan(mesh.stats.stones * 0.02);
  });

  it('is drawn without motion unless that is asked for', () => {
    const still = createHouseObject(barn, [mesh]);
    expect(still.motion).toBeNull();
    expect(still.levels[0]?.children.every((child) => !('geometry' in child) || !(child.geometry as { hasAttribute(name: string): boolean }).hasAttribute('stonePivot'))).toBe(true);
  });
});

describe('the frame of a sketch', () => {
  it('has a beam at every edge of a roof, and none across a flat face', () => {
    const quad = (a: number[], b: number[], c: number[], d: number[]): number[] => [...a, ...b, ...c, ...a, ...c, ...d, ...c, ...b, ...a];
    const [e, f, r, s, g, h] = [[0, 0, 0], [4, 0, 0], [4, 2, 1.5], [0, 2, 1.5], [4, 0, 3], [0, 0, 3]];
    expect(frameOf(Float32Array.from([...quad(e!, f!, r!, s!), ...quad(s!, r!, g!, h!)]))).toHaveLength(7);
  });
});
