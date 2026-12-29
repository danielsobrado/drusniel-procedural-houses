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

test('a rotated neighbour blocks a sun bounce and slices match a full solve', async () => {
  const { nearbyCasters } = await import('../../src/engine/lighting/nearbyCasters');
  const { solveRoom, solveSlices } = await import('../../src/engine/lighting/solveRoom');
  const make = (z: number) => ({
    shut: { x: 0, y: 0, z, yaw: Math.PI / 2, reach: 2 },
    shell: { parts: [{
      slot: 'roof', positions: new Float32Array([-1, 2, -1, 1, 2, -1, 1, 2, 1, -1, 2, 1]),
      indices: new Uint16Array([0, 1, 2, 0, 2, 3])
    }] }
  } as unknown as import('../../src/engine/OpenHouses').Visitable);
  const home = make(0);
  const casters = nearbyCasters(home,[home,make(-2),make(100)]);
  expect(casters).toHaveLength(1);
  expect(casters[0]!.x).toBeCloseTo(2);
  const data = {
    positions: new Float32Array(6), normals: new Float32Array([0,1,0,0,1,0]),
    starts: new Uint32Array([0,0,1]), senders: new Uint16Array([1]), weights: new Float32Array([0.5]),
    diffuse: new Float32Array(6).fill(0.5), illumination: new Uint8Array(4)
  };
  const input = { sun: [Math.SQRT1_2,Math.SQRT1_2,0], power: [1,1,1], daylight: [0,0,0], dusk: 0 } as const;
  const run = (blocked: boolean) => {
    const job = solveSlices(data,input,undefined,blocked ? receivers(casters) : undefined,10,1);
    expect(job.next().done).toBe(false);
    const result = job.next();
    if (!result.done) throw Error('Unfinished solve');
    return result.value;
  };
  expect(run(false)).toEqual(solveRoom(data,input));
  expect(run(false)[3]).toBeGreaterThan(0);
  expect(run(true)[3]).toBe(0);
});

test('a roof blocks a lamp but never receives a floor pool', () => {
  const parts = [{slot:'roof' as const,positions:new Float32Array([-2,1,-2,2,1,-2,0,1,2]),indices:new Uint16Array([0,1,2])}];
  const hit=receivers([{parts,x:0,y:0,z:0,yaw:0}]);
  expect(hit([0,2,0],[0,0,0])).toBe(1);
  expect(surfaceBelow(hit,0,0,2,0)).toBeNaN();
});
