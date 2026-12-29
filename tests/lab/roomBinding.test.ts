import { test, expect, vi } from 'vitest';
import { roomTexels } from '../../src/engine/lighting/roomTexels';
import { bindRoom } from '../../src/engine/lighting/RoomBinding';
import type { LabStage } from '../../src/engine/LabStage';
import type { HouseMesh } from '../../src/library/HouseMesh';

test('only the newest live placement publishes and closing cancels pending work', () => {
  vi.useFakeTimers();
  const terminate = vi.fn();
  let send: (revision: number) => void = () => {};
  class FakeWorker {
    postMessage = vi.fn();
    terminate = terminate;
    onmessage?: (message: unknown) => void;
    constructor() {
      send = (revision) => this.onmessage?.({ data: { revision, result: roomTexels(new Float32Array([1, 0, 0])) } });
    }
  }
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('window', globalThis);
  try {
    const stage = {
      lightStats: { published: 0, discarded: 0, failures: 0, active: 0, bytes: 0, peakPublishMs: 0 },
      tasks: new Set<(seconds: number) => boolean>(),
      lightJobs: new Set(),
      relight: new Set<() => void>(),
      look: vi.fn(),
      weather: { dusk: 0 },
      sunlight: { from: { x: 1, y: 0, z: 0 }, power: 1, color: { r: 1, g: 1, b: 1 }, daylight: { r: 1, g: 1, b: 1 } }
    };
    const mesh = { parts: [], transport: { positions: new Float32Array(3), starts: new Uint32Array(2) } };
    const binding = bindRoom(stage as unknown as LabStage, mesh as unknown as HouseMesh, 0)!;
    vi.runAllTimers();
    stage.sunlight.power = 2;
    stage.relight.forEach((refresh) => refresh());
    send(1);
    expect(stage.look).not.toHaveBeenCalled();
    vi.runAllTimers();
    send(2);
    expect(stage.look).toHaveBeenCalledTimes(1);
    expect(binding.map.image.data![7]).toBe(15360);
    expect(stage.lightJobs.size).toBe(0);
    expect(binding.blend.amount.value).toBe(0);
    stage.sunlight.power = 3;
    stage.relight.forEach((refresh) => refresh());
    vi.runAllTimers();
    send(2);
    send(3);
    expect(stage.lightStats.published).toBe(1);
    expect(stage.lightJobs.size).toBe(1);
    stage.tasks.forEach((tick) => tick(1));
    expect(stage.lightStats.published).toBe(2);
    expect(stage.lightJobs.size).toBe(0);
    expect(binding.blend.amount.value).toBe(0);
    stage.tasks.forEach((tick) => tick(1));
    expect(binding.blend.amount.value).toBe(1);
    expect(stage.tasks.size).toBe(0);
    stage.sunlight.power = 4;
    stage.relight.forEach((refresh) => refresh());
    vi.runAllTimers();
    binding.dispose();
    send(4);
    expect(stage.look).toHaveBeenCalledTimes(2);
    expect(stage.lightStats).toMatchObject({ published: 2, discarded: 2, failures: 0, active: 0, bytes: 0 });
    expect(terminate).toHaveBeenCalledOnce();
    expect(stage.relight.size + stage.lightJobs.size).toBe(0);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
