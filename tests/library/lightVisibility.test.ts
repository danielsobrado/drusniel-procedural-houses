import { expect, test } from 'vitest';
import { lightIndex } from '../../src/library/interior/lightIndex';
import { solveRoom } from '../../src/engine/lighting/solveRoom';
import { houseKey } from '../../src/library/houseStore';
import { createHouseRecipe } from '../../src/library/presets';
import { generateHouse } from '../../src/library/generateHouse';
import { houseTransferables, meshBytes } from '../../src/library/HouseMesh';

test('finite rays from outside, endpoints and either winding', () => {
  const { firstHit } = lightIndex([
    { slot: 'stone', positions: new Float32Array([1, 0, -1, 1, 2, -1, 1, 2, 1, 1, 0, 1]), indices: new Uint16Array([0, 1, 2, 0, 3, 2]) }
  ]);
  expect(firstHit([0, 1, 0], [2, 1, 0])?.distance).toBe(1);
  expect(firstHit([2, 1, 0], [0, 1, 0])?.offset).toBe(0);
  expect(firstHit([0, 1, 0], [1, 1, 0])).toBeNull();
  expect(firstHit([0, 1, 0], [0, 1, 0])).toBeNull();
  let count = 0;
  for (let i = 0; i < 10000; i++) {
    const y = ((i % 100) + 0.5) / 25 - 1,
      z = (Math.floor(i / 100) + 0.5) / 25 - 2;
    if (!!firstHit([-1, y, z], [2, y, z]) !== (y > 0 && y < 2 && Math.abs(z) < 1)) count++;
  }
  expect(count).toBe(0);
});
test('a single coloured bounce does not add direct sunlight twice', () => {
  const result = solveRoom(
    {
      starts: new Uint32Array([0, 0, 1]),
      senders: new Uint16Array([1]),
      weights: new Float32Array([0.25]),
      illumination: new Uint8Array(4),
      normals: new Float32Array([0, 1, 0, 0, 1, 0]),
      positions: new Float32Array(6),
      diffuse: new Float32Array([0.8, 0.2, 0.1, 1, 1, 1])
    },
    { sun: [0, 1, 0], power: [2 * Math.PI, 2 * Math.PI, 2 * Math.PI], daylight: [0, 0, 0], dusk: 0 }
  );
  expect([...result]).toEqual([...new Float32Array([0, 0, 0, 0.4, 0.1, 0.05])]);
});
test('transport survives transfer and distinct cache keys', { timeout: 60000 }, () => {
  expect(houseKey('x', 'near', false, true, 'visible')).not.toBe(houseKey('x', 'near', false, true, 'transport'));
  expect(houseKey('x', 'far', false, true, 'visible')).toBe(houseKey('x', 'far', false, true, 'transport'));
  const mesh = generateHouse(createHouseRecipe('house-cottage', { seed: 7 }), { interior: true, bake: 'transport' });
  const bytes = meshBytes(mesh);
  expect(mesh.stats.bytes).toBe(bytes);
  expect(houseTransferables([mesh])).toContain(mesh.eaves.buffer);
  const copy = structuredClone(mesh, { transfer: houseTransferables([mesh]) });
  expect(meshBytes(copy)).toBe(bytes);
  const { starts, weights, senders } = copy.transport!;
  expect(starts.length).toBeGreaterThan(1);
  expect(weights.length).toBeGreaterThan(0);
  let worst = 0;
  for (let i = 0; i < starts.length - 1; i++) {
    let total = 0;
    for (let k = starts[i]!; k < starts[i + 1]!; k++) {
      if (!senders[k] || senders[k]! >= starts.length) throw Error('Invalid sender');
      total += weights[k]!;
    }
    worst = Math.max(worst, total);
  }
  expect(worst).toBeLessThanOrEqual(1.000001);
});
test('each emitter can be extinguished independently without resampling', () => {
  const data = {
    positions: new Float32Array(3),
    normals: new Float32Array([0, 1, 0]),
    diffuse: new Float32Array(3),
    illumination: new Uint8Array(2),
    starts: new Uint32Array(2),
    senders: new Uint16Array(),
    weights: new Float32Array(),
    fireStarts: new Uint32Array([0, 2]),
    fireIds: new Uint32Array([0, 1]),
    fireWeights: new Float32Array([0.125, 0.25])
  };
  const red = (firePower: number[]) => solveRoom(data, { sun: [0, 1, 0], power: [0, 0, 0], daylight: [0, 0, 0], dusk: 0, firePower })[0];
  expect([red([0, 0]), red([1, 0]), red([0, 1]), red([1, 1])]).toEqual([0, 0.25, 0.5, 0.75]);
});

test('disconnected surfaces in one cell keep distinct IDs and overflow falls back by room',async()=>{
  const { samples } = await import('../../src/library/interior/surfaceSamples');
  const part = {
    slot:'wood', positions:new Float32Array([0,0,0, 0.1,0,0, 0,0,0.1, 0,0.03,0, 0.1,0.03,0, 0,0.03,0.1]),
    normals:new Float32Array(Array(6).fill([0,1,0]).flat()), samples:new Uint16Array(6).fill(1),
    indices:new Uint16Array([0,1,2,3,4,5])
  } as const;
  const run = (limit:number, plane?:number, light=new Uint8Array(12)) => samples([part as unknown as import('../../src/library/meshPieces').OpenPart], [light],
    [{plan:{openings:[]}} as unknown as import('../../src/library/interior/roomLight').LitRoom],0.25,limit,plane);
  const lit = run(2, 0, new Uint8Array([0,0, 40,0, 0,9, 0,0, 0,0, 0,0]));
  expect(lit.positions[0]).toBeCloseTo(0.1);
  expect(lit.illumination).toEqual([40,0,0,0]);
  expect([...run(2).ids[0]!]).toEqual([1,1,1,2,2,2]);
  expect([...run(2,0.02).ids[0]!]).toEqual([1,1,1,2,2,2]);
  expect([...run(2,0.05).ids[0]!]).toEqual([1,1,1,1,1,1]);
  const capped=run(1);
  expect(capped.dropped).toEqual([0]);
  expect(capped.positions).toHaveLength(0);
  expect([...capped.ids[0]!]).toEqual([0,0,0,0,0,0]);
});

test('indexed segments agree with a direct triangle scan for arbitrary directions',async()=>{
  const { Ray, Vector3 } = await import('three');
  let seed = 93;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32)*4-2;
  const positions = Float32Array.from({ length: 24*9 }, random);
  const indices = Uint16Array.from({ length: positions.length/3 },(_,i)=>i);
  const index = lightIndex([{positions,indices,slot:'stone'}]);
  const vertices = Array.from(indices, i => new Vector3().fromArray(positions,i*3));
  const point = () => new Vector3(random(),random(),random());
  const hit = new Vector3();
  for(let i=0;i<10000;i++) {
    const a=point(), b=point(), length=a.distanceTo(b);
    const ray = new Ray(a,b.clone().sub(a).normalize());
    let nearest=Infinity;
    for(let j=0;j<vertices.length;j+=3) {
      if(!ray.intersectTriangle(vertices[j]!,vertices[j+1]!,vertices[j+2]!,false,hit)) continue;
      const d=hit.distanceTo(a);
      if(d>0.005 && d<length-0.005) nearest=Math.min(nearest,d);
    }
    const actual=index.firstHit(a.toArray(),b.toArray())?.distance ?? Infinity;
    if((actual!==nearest && Math.abs(actual-nearest)>1e-7) || index.blocked(a.toArray(),b.toArray())!==Number.isFinite(nearest)) throw Error('Ray '+i);
  }
});

test('mixed-direction edge crossings see the same blocker from either side', () => {
  const index = lightIndex([{
    slot: 'stone',
    positions: new Float32Array([0,0,-1, 0,0,1, 0,1,0, -1,-1,1, -1,1,1, 1,1,1]),
    indices: new Uint16Array([0,1,2,3,4,5])
  }]);
  const a = [-0.125, 0.125, 0] as const;
  const b = [0.125, -0.125, 0] as const;
  expect(index.blocked(a,b)).toBe(true);
  expect(index.blocked(b,a)).toBe(true);
  expect(index.firstHit(a,b)?.offset).toBe(0);
});
