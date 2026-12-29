import type { Transport } from '../../library/interior/transportSamples';
import type { LightIndex, Point } from '../../library/interior/lightIndex';

export interface LightInput {
  sun: Point;
  power: Point;
  daylight: Point;
  dusk: number;
  lamp?: number;
  firePower?: readonly number[];
}

type Occlusion = (from: Point, to: Point) => number;

export function solveRoom(data: Transport, input: LightInput, index?: LightIndex) {
  return solveSlices(data,input,index).next().value as Float32Array;
}

export function* solveSlices(data: Transport, input: LightInput, index?: LightIndex, neighbours?: Occlusion,
  range = 0, batch = Infinity): Generator<void,Float32Array> {
  const { starts, senders, weights, diffuse, illumination, normals, positions } = data;
  const outgoing = new Float32Array(positions.length);
  const result = new Float32Array(positions.length);
  const { sun, power, daylight, dusk } = input;
  const warm = [1, 0.43, 0.13];
  const reach = range + (index && !index.bounds.isEmpty() ? index.bounds.min.distanceTo(index.bounds.max) + 1 : 0);
  for (let i = 0; i < starts.length - 1; i++) {
    if (i && i % batch === 0) yield;
    const j = i * 3;
    const p: Point = [positions[j]!, positions[j + 1]!, positions[j + 2]!];
    let facing = Math.max(0, normals[j]! * sun[0] + normals[j + 1]! * sun[1] + normals[j + 2]! * sun[2]);
    if (facing && reach) {
      const end: Point = [p[0]+sun[0]*reach,p[1]+sun[1]*reach,p[2]+sun[2]*reach];
      if (index?.blocked(p,end) || (neighbours && Number.isFinite(neighbours(p,end)))) facing = 0;
    }
    const sky = data.sky?.[i] ?? illumination[2 * i]! / 255;
    let fire = illumination[2 * i + 1]! / 255;
    if (data.fireStarts && data.fireIds && data.fireWeights) {
      fire = 0;
      for (let f = data.fireStarts[i]!; f < data.fireStarts[i + 1]!; f++) fire += data.fireWeights[f]! * (input.firePower?.[data.fireIds[f]!] ?? 1);
      fire = Math.min(1, fire);
    }
    for (let k = 0; k < 3; k++) {
      const direct = daylight[k]! * sky + warm[k]! * (2 + 0.8 * dusk) * fire * (input.lamp ?? 1);
      outgoing[j + k] = diffuse[j + k]! * (direct + (power[k]! * facing) / Math.PI);
      result[j + k] = direct;
    }
  }
  for (let i = 0; i < starts.length - 1; i++) {
    for (let link = starts[i]!; link < starts[i + 1]!; link++) {
      const j = (senders[link]! - 1) * 3;
      for (let k = 0; k < 3; k++) result[i * 3 + k] = result[i * 3 + k]! + outgoing[j + k]! * weights[link]!;
    }
  }
  return result;
}
