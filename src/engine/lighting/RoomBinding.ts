import { DataTexture, DataUtils, HalfFloatType, RGBAFormat } from 'three/webgpu';
import type { HouseMesh } from '../../library/HouseMesh';
import type { LabStage } from '../LabStage';
import { lighting } from './LightingPolicy';
import type { Receiver } from './fireReceivers';
import type { LightInput } from './solveRoom';

const width = 128;
export function bindRoom(stage: LabStage, mesh: HouseMesh, yaw: number, neighbours: Receiver[] = []) {
  if (!mesh.transport) return;
  const size = width * Math.ceil(mesh.transport.starts.length / width);
  const empty = () => new Uint16Array(size * 4);
  let back = empty();
  const map = new DataTexture(empty(), width, size / width, RGBAFormat, HalfFloatType);
  map.needsUpdate = true;
  const stats = stage.lightStats;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./room.worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    stats.failures++;
    map.dispose();
    console.warn('Room worker unavailable, using the baked result', error);
    return;
  }
  stats.active++;
  stats.bytes += back.byteLength * 2;
  let wanted = 0,
    running = false,
    disposed = false,
    last = '',
    timer = 0;
  let pending: LightInput | undefined;
  function submit() {
    timer = 0;
    if (!pending || running || disposed) return;
    running = true;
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
      dusk: stage.weather.dusk
    };
    const key = JSON.stringify(input);
    if (key === last) return;
    last = key;
    if (running && !pending) {
      try { worker.postMessage({ cancel: true }); }
      catch (error) { fail(String(error)); return; }
    }
    pending = input;
    stage.lightJobs.add(request);
    wanted++;
    if (!timer && !running) timer = window.setTimeout(submit, wanted === 1 ? 0 : 1000 / lighting.dragHz);
  }
  function stop() {
    if (disposed) return;
    stats.active--;
    stats.bytes -= back.byteLength * 2;
    disposed = true;
    clearTimeout(timer);
    worker.terminate();
    stage.lightJobs.delete(request);
    stage.relight.delete(request);
  }
  function fail(message: string) {
    if (disposed) return;
    stats.failures++;
    console.warn('Room lighting reverted to the baked result', message);
    stop();
    map.image.data!.fill(0);
    map.needsUpdate = true;
    stage.look();
  }
  worker.onerror = (event) => fail(event.message);
  worker.onmessageerror = () => fail('Invalid worker response');
  worker.onmessage = ({ data: { revision, result } }: MessageEvent<{ revision: number; result: Float32Array }>) => {
    running = false;
    if (disposed) return;
    if (revision !== wanted) {
      stats.discarded++;
      if (!timer) timer = window.setTimeout(submit, 1000 / lighting.dragHz);
      return;
    }
    const start = performance.now();
    if (!(result instanceof Float32Array) || result.length !== mesh.transport!.positions.length || !result.every(Number.isFinite)) return fail('Invalid room texture');
    for (let j = 0; j < result.length; j += 3) {
      const dst = (j / 3 + 1) * 4;
      for (let c = 0; c < 3; c++) back[dst + c] = DataUtils.toHalfFloat(Math.max(0, Math.min(65504, result[j + c]!)));
      back[dst + 3] = DataUtils.toHalfFloat(1);
    }
    const old = map.image.data;
    map.image.data = back;
    back = old as Uint16Array<ArrayBuffer>;
    map.needsUpdate = true;
    stats.published++;
    stats.peakPublishMs = Math.max(stats.peakPublishMs, performance.now() - start);
    stage.lightJobs.delete(request);
    stage.look();
  };
  try {
    worker.postMessage({ neighbours, transport: mesh.transport,
      room: mesh.parts.find(part => part.slot === 'room')?.room, parts: mesh.parts.map(({ slot, positions, indices }) => ({ slot, positions, indices })) });
  } catch (error) {
    fail(String(error));
    map.dispose();
    return;
  }
  stage.relight.add(request);
  request();
  return {
    map,
    dispose() {
      stop();
      map.dispose();
    }
  };
}
