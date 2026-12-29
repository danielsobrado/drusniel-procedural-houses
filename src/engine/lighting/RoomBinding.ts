import { DataTexture, HalfFloatType, RGBAFormat } from 'three/webgpu';
import type { HouseMesh } from '../../library/HouseMesh';
import type { LabStage } from '../LabStage';
import { lampLevel } from './windowSchedule';
import { lighting } from './LightingPolicy';
import type { Receiver } from './fireReceivers';
import type { LightInput } from './solveRoom';

import { uniform } from 'three/tsl';
import { roomWidth as width, texelCount } from './roomTexels';
export function bindRoom(
  stage: LabStage,
  mesh: HouseMesh,
  yaw: number,
  neighbours: Receiver[] = [],
  placement?: { seed: number; x: number; z: number }
) {
  if (!mesh.transport) return;
  const size = texelCount(mesh.transport.starts.length - 1);
  const texture = () => new DataTexture(new Uint16Array(size * 4), width, size / width, RGBAFormat, HalfFloatType);
  const map = texture();
  const previous = texture();
  const amount = uniform(1);
  const bytes = size * 4 * Uint16Array.BYTES_PER_ELEMENT * 2;
  map.needsUpdate = previous.needsUpdate = true;
  let queued: Uint16Array | undefined;
  function fade(seconds: number) {
    amount.value = stage.still ? 1 : Math.min(1, amount.value + (seconds * 1000) / lighting.transitionMs);
    if (amount.value === 1) {
      if (queued) update(queued);
      if (amount.value === 1) stage.tasks.delete(fade);
    }
    return true;
  }
  const stats = stage.lightStats;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./room.worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    stats.failures++;
    previous.dispose();
    map.dispose();
    console.warn('Room worker unavailable, using the baked result', error);
    return;
  }
  stats.active++;
  stats.bytes += bytes;
  let wanted = 0,
    running = 0,
    disposed = false,
    last = '',
    timer = 0;
  let pending: LightInput | undefined;
  function submit() {
    timer = 0;
    if (!pending || running || disposed) return;
    running = wanted;
    try {
      worker.postMessage({ revision: wanted, input: pending });
    } catch (error) {
      fail(String(error));
    }
    pending = undefined;
  }
  function request() {
    if (disposed) return;
    const { from, color, power, daylight } = stage.sunlight;
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    const input: LightInput = {
      sun: [from.x * cos - from.z * sin, from.y, from.z * cos + from.x * sin],
      power: [color.r * power, color.g * power, color.b * power],
      daylight: [daylight.r, daylight.g, daylight.b],
      lamp: placement ? lampLevel(placement.seed, placement.x, placement.z, stage.weather.dusk) : 1,
      dusk: stage.weather.dusk
    };
    const key = JSON.stringify(input);
    if (key === last) return;
    last = key;
    queued = undefined;
    if (running && !pending) {
      try {
        worker.postMessage({ cancel: true });
      } catch (error) {
        fail(String(error));
        return;
      }
    }
    pending = input;
    stage.lightJobs.add(request);
    stage.display?.changed();
    wanted++;
    if (!timer && !running) timer = window.setTimeout(submit, wanted === 1 ? 0 : 1000 / lighting.dragHz);
  }
  function stop() {
    if (disposed) return;
    stats.active--;
    stats.bytes -= bytes;
    disposed = true;
    queued = undefined;
    clearTimeout(timer);
    stage.tasks.delete(fade);
    worker.terminate();
    stage.lightJobs.delete(request);
    stage.display?.changed();
    stage.relight.delete(request);
  }
  function fail(message: string) {
    if (disposed) return;
    stats.failures++;
    console.warn('Room lighting reverted to the baked result', message);
    stop();
    amount.value = 1;
    map.image.data!.fill(0);
    map.needsUpdate = true;
    stage.look();
  }
  worker.onerror = (event) => fail(event.message);
  worker.onmessageerror = () => fail('Invalid worker response');
  worker.onmessage = ({ data }: MessageEvent<{ revision: number; result?: Uint16Array }>) => {
    if (disposed) return;
    if (!data || !Number.isSafeInteger(data.revision) || data.revision < 1 || data.revision > wanted) return fail('Invalid worker revision');
    const { revision, result } = data;
    if (revision !== running) {
      if (revision > running && running) return fail('Unsubmitted worker revision');
      stats.discarded++;
      return;
    }
    running = 0;
    if (revision !== wanted) {
      stats.discarded++;
      if (!timer) timer = window.setTimeout(submit, 1000 / lighting.dragHz);
      return;
    }
    if (!(result instanceof Uint16Array) || result.length !== size * 4 || result[3] !== 0) return fail('Invalid room texture');
    if (amount.value < 1 && !stage.still) {
      // Finish the current crossfade before reusing its source texture.
      queued = result;
      return;
    }
    update(result);
  };
  function update(result: Uint16Array) {
    queued = undefined;
    const start = performance.now();
    previous.image.data = map.image.data;
    map.image.data = result;
    previous.needsUpdate = map.needsUpdate = true;
    amount.value = stage.still ? 1 : 0;
    if (!stage.still && !stage.tasks.has(fade)) stage.tasks.add(fade);
    stats.published++;
    stats.peakPublishMs = Math.max(stats.peakPublishMs, performance.now() - start);
    stage.lightJobs.delete(request);
    stage.display?.changed();
    stage.look();
  }
  try {
    worker.postMessage({
      neighbours,
      transport: mesh.transport,
      room: mesh.parts.find((part) => part.slot === 'room')?.room,
      parts: mesh.parts.map(({ slot, positions, indices }) => ({ slot, positions, indices }))
    });
  } catch (error) {
    fail(String(error));
    previous.dispose();
    map.dispose();
    return;
  }
  stage.relight.add(request);
  request();
  return {
    map,
    blend: { previous, amount },
    dispose() {
      stop();
      previous.dispose();
      map.dispose();
    }
  };
}
