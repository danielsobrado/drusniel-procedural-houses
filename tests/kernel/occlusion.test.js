import { expect, test } from 'vitest';
import { bakeOcclusion } from '../../src/kernel/occlusion.js';

function part(slot, positions, normals = positions, indices = []) {
  return { slot, positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint16Array(indices) };
}

test('each cavity ray counts once, including rays crossing the origin', () => {
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const normal = [0, 0, 0];
    normal[axis] = sign;
    const at = distance => normal.map(value => value * distance);
    const probes = part('foliage', [...at(-0.25), ...at(-0.25)], [...normal, ...at(-1)]);
    const wall = part('stone', [...at(0.25), ...at(0.5), ...at(0.75)]);
    const [shade] = bakeOcclusion([probes, wall]);
    expect(Array.from(shade)).toEqual([204, 255]);
  }
});

test('the middle of a long edge blocks a ray even when both corners miss', () => {
  const probe = part('foliage', [0, 0, 0], [0, 0, 1]);
  const wall = part('wood', [-1.25, 0, 0.5, 1.25, 0, 0.5, 1.25, 2, 0.5], undefined, [0, 1, 2]);
  const [shade] = bakeOcclusion([probe, wall]);
  expect(shade[0]).toBeLessThan(255);
});
