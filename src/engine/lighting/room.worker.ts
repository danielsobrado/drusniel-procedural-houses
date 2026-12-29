import type { Transport } from '../../library/interior/transportSamples';
import { lightIndex, type LightIndex, type Surface } from '../../library/interior/lightIndex';
import { solveRoom, type LightInput } from './solveRoom';

let index: LightIndex;
let transport: Transport;
self.onmessage = ({ data }: MessageEvent<{ parts: Surface[]; transport: Transport } | { revision: number; input: LightInput }>) => {
  if ('parts' in data) {
    index = lightIndex(data.parts);
    transport = data.transport;
    return;
  }
  const result = solveRoom(transport, data.input, index);
  self.postMessage({ revision: data.revision, result }, { transfer: [result.buffer] });
};
