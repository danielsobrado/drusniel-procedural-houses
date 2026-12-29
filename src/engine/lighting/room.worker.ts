import type { Transport } from '../../library/interior/transportSamples';
import { lightIndex, type LightIndex, type Surface } from '../../library/interior/lightIndex';
import { solveSlices, type LightInput } from './solveRoom';
import { receivers, type Receiver } from './fireReceivers';
import { roomTexels } from './roomTexels';
import { lighting } from './LightingPolicy';

type Request = { parts: Surface[]; transport: Transport; neighbours: Receiver[]; room?: Uint8Array }
  | { revision: number; input: LightInput } | { cancel: true };

let index: LightIndex;
let transport: Transport;
let casters: ReturnType<typeof receivers> | undefined;
let cancelled = false;

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if ('parts' in data) {
    const flames = data.room && Array.from({length:data.room.length/2}, (_,i) => data.room![i*2+1] === 255);
    index = lightIndex(data.parts, flames);
    casters = data.neighbours.length ? receivers(data.neighbours) : undefined;
    transport = data.transport;
    return;
  }
  if ('cancel' in data) {
    cancelled = true;
    return;
  }
  cancelled = false;
  const revision = data.revision;
  const solve = solveSlices(transport,data.input,index,casters,casters ? lighting.casterRangeM : 0,lighting.solveBatch);
  function run() {
    if (cancelled) {
      self.postMessage({revision});
      return;
    }
    const step = solve.next();
    if (!step.done) {
      setTimeout(run,0);
      return;
    }
    const result = roomTexels(step.value);
    self.postMessage({revision,result},{ transfer: [result.buffer] });
  }
  run();
};
