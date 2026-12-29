import { expect, test } from 'vitest';
import { receivers, surfaceBelow } from '../../src/engine/lighting/fireReceivers';
test('raised deck takes light before water, including rotated copies', () => {
  const parts = [
    { slot: 'wood' as const, positions: new Float32Array([-1, 2, -1, 1, 2, -1, 1, 2, 1, -1, 2, 1]), indices: new Uint16Array([0, 1, 2, 0, 2, 3]) }
  ];
  const test = receivers([
    { parts, x: 0, y: 0, z: 0, yaw: 0 },
    { parts, x: 7, y: 2, z: -3, yaw: Math.PI / 2 }
  ]);
  expect(surfaceBelow(test, 0, 0, 3, 0)).toBe(2);
  expect(surfaceBelow(test, 2, 0, 3, 0)).toBe(0);
  expect(surfaceBelow(test, 7, -3, 5, 0)).toBe(4);
  expect(test([0, 3, 0], [0, 0, 0])).toBe(1);
});
