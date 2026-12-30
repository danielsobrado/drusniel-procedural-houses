import { expect, test } from 'vitest';
import { bakeDaylight } from '../../src/library/interior/daylightProbes';
import { solveRoom } from '../../src/engine/lighting/solveRoom';
import type { Transport } from '../../src/library/interior/transportSamples';

test('directional daylight transfers colour twice without adding direct light to a sealed sample', () => {
  const data: Transport = {
    positions: new Float32Array(12), normals: new Float32Array(12),
    sky: Float32Array.of(1,0,0,0), illumination: new Uint8Array(8),
    diffuse: Float32Array.of(1,0.5,0, 1,1,1, 1,1,1, 1,1,1),
    starts: Uint32Array.of(0,0,1,2,2), senders: Uint16Array.of(1,2), weights: Float32Array.of(0.5,0.5)
  };
  const solve = (x: number, power: number) => solveRoom(data, {
    sun: [x,0,0], power: [power,power,power], daylight: [1,1,1], dusk: 0
  });
  const legacy = solve(1,0);
  const moments = new Float32Array(12);
  moments[0] = 1;
  data.daylightProbe = bakeDaylight(data,moments);
  const diffuse = solve(1,0);
  expect(diffuse.slice(0,6)).toEqual(legacy.slice(0,6));
  expect(diffuse[6]).toBeGreaterThan(0);
  expect(diffuse[6]).toBeLessThan(diffuse[3]!);
  expect(diffuse[7]).toBe(diffuse[6]! / 2);
  expect(diffuse[8]).toBe(0);
  expect(solve(1,1)[6]).toBeGreaterThan(solve(-1,1)[6]!);
  expect(solve(1,1).slice(9)).toEqual(new Float32Array(3));
});
