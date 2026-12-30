import type { Transport } from './transportSamples';
import { probes } from './roomTransport.generated.json';

// Four RGB coefficients per receiver. The first moment points towards visible sky.
export const probeStride = 12;

export function bakeDaylight(data: Transport, moments: Float32Array): Float32Array {
  const { starts, senders, weights, sky, diffuse } = data;
  const count = starts.length - 1;
  const first = new Float32Array(count * probeStride);
  for (let i = 0; i < count; i++) {
    for (let link = starts[i]!; link < starts[i+1]!; link++) {
      const source = senders[link]! - 1;
      for (let c = 0; c < 3; c++) {
        const gain = weights[link]! * diffuse[3*source+c]!;
        const base = i*probeStride+c;
        first[base] = first[base]! + gain * sky![source]!;
        for (let axis = 0; axis < 3; axis++) {
          const dst = base+3*(axis+1);
          first[dst] = first[dst]! + gain * moments[3*source+axis]!;
        }
      }
    }
  }
  if (!probes.secondaryBounce) return first;
  const total = first.slice();
  for (let i = 0; i < count; i++) {
    for (let link = starts[i]!; link < starts[i+1]!; link++) {
      const source = senders[link]! - 1;
      const gain = weights[link]! * probes.secondaryBounce;
      for (let k = 0; k < probeStride; k++) {
        const dst = i*probeStride+k;
        total[dst] = total[dst]! + gain * diffuse[3*source+k%3]! * first[source*probeStride+k]!;
      }
    }
  }
  return total;
}
