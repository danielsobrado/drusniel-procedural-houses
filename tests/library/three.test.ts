import { LOD, Mesh } from 'three/webgpu';
import { describe, expect, test, vi } from 'vitest';
import { createHouseRecipe } from '../../src/library/presets';
import { generateHouse } from '../../src/library/index';
import { createHouse, createHouseBuilder, createHouseWeather, housePartOf } from '../../src/library/three/index';
import type { HouseReply, HouseRequest } from '../../src/library/houseMessages';

test('a house arrives with levels, materials and pickable parts', async () => {
  const house = await createHouse(createHouseRecipe('house-cottage'));
  expect(house.object).toBeInstanceOf(LOD);
  const meshes: Mesh[] = [];
  house.object.traverse((child) => { if (child instanceof Mesh) meshes.push(child); });
  expect(meshes.every((mesh) => mesh.material && housePartOf(mesh))).toBe(true);
  expect(meshes.every((mesh) => mesh.geometry.getAttribute('houseAo').count === mesh.geometry.getAttribute('position').count)).toBe(true);
  const disposed = vi.fn();
  for (const mesh of meshes) mesh.geometry.addEventListener('dispose', disposed);
  house.dispose();
  expect(disposed).toHaveBeenCalledTimes(meshes.length);
});

test('weather refuses what it does not know', () => {
  const weather = createHouseWeather({ snow: 0.4 });
  expect(() => weather.set({ hail: 1 } as object)).toThrow('Unknown weather');
  expect(() => weather.set({ snow: Number.NaN })).toThrow('must be a number');
});

describe('builder', () => {
  /** A worker that answers when told to. */
  class SlowWorker {
    static all: SlowWorker[] = [];
    onmessage: ((event: { data: HouseReply }) => void) | null = null;
    onerror: ((event: { preventDefault(): void; message: string }) => void) | null = null;
    asked: HouseRequest[] = [];
    terminate = vi.fn();
    constructor() { SlowWorker.all.push(this); }
    postMessage(request: HouseRequest): void { this.asked.push(request); }
    answer(): void { this.onmessage?.({ data: { id: this.asked.at(-1)!.id, meshes: [] } }); }
  }
  const recipe = createHouseRecipe('prop-well');
  const open = (workers = 1) => {
    SlowWorker.all = [];
    return createHouseBuilder({ createWorker: () => new SlowWorker() as unknown as Worker, workers });
  };

  test('builds one after another and skips what was dropped while waiting', async () => {
    const builder = open();
    const stop = new AbortController();
    const first = builder.build(recipe);
    const second = builder.build(recipe, { signal: stop.signal });
    const third = builder.build(recipe);
    const [worker] = SlowWorker.all;
    expect(worker!.asked).toHaveLength(1);
    stop.abort();
    worker!.answer();
    await expect(first).resolves.toEqual([]);
    await expect(second).rejects.toThrow();
    expect(worker!.asked).toHaveLength(2);
    worker!.answer();
    await expect(third).resolves.toEqual([]);
  });

  test('replaces a worker that broke', async () => {
    const builder = open();
    const broken = builder.build(recipe);
    SlowWorker.all[0]!.onerror?.({ preventDefault() {}, message: 'out of memory' });
    await expect(broken).rejects.toThrow('out of memory');
    const next = builder.build(recipe);
    expect(SlowWorker.all).toHaveLength(2);
    SlowWorker.all[1]!.answer();
    await expect(next).resolves.toEqual([]);
  });

  test('gives up its work when closed', async () => {
    const builder = open(2);
    const waiting = [builder.build(recipe), builder.build(recipe), builder.build(recipe)];
    builder.dispose();
    for (const build of waiting) await expect(build).rejects.toThrow('closed');
    expect(SlowWorker.all.every(({ terminate }) => terminate.mock.calls.length === 1)).toBe(true);
    await expect(builder.build(recipe)).rejects.toThrow('closed');
  });
});

test('works without a worker', async () => {
  const [mesh] = await createHouseBuilder().build(createHouseRecipe('prop-well'));
  expect(mesh!.parts).toHaveLength(generateHouse(createHouseRecipe('prop-well')).parts.length);
});
