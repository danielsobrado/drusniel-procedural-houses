import { LOD, Mesh } from 'three/webgpu';
import { describe, expect, test, vi } from 'vitest';
import { createHouseRecipe } from '../../src/library/presets';
import { generateHouse } from '../../src/library/index';
import { createHouse, createHouseBuilder, createHouseWeather, housePartOf } from '../../src/library/three/index';
import type { HouseMesh } from '../../src/library/HouseMesh';
import type { HouseReply, HouseRequest } from '../../src/library/houseMessages';

test('a house arrives with levels, materials and pickable parts', async () => {
  const house = await createHouse(createHouseRecipe('house-cottage'));
  expect(house.object).toBeInstanceOf(LOD);
  const meshes: Mesh[] = [];
  house.object.traverse((child) => { if (child instanceof Mesh) meshes.push(child); });
  // Ice is no part of the house: it is there once in each level that shows it, and nobody can pick it.
  const parts = meshes.filter(({ name }) => name !== 'icicles');
  expect(meshes.length - parts.length).toBe(2);
  expect(parts.every((mesh) => mesh.material && housePartOf(mesh))).toBe(true);
  expect(parts.every((mesh) => mesh.geometry.getAttribute('houseAo').count === mesh.geometry.getAttribute('position').count)).toBe(true);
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
    onmessageerror?: () => void;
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
    const second = builder.build({ ...recipe, seed: 902 }, { signal: stop.signal });
    const third = builder.build({ ...recipe, seed: 903 });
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

  test('builds a house once for all who ask, and one who leaves takes it from nobody', async () => {
    const builder = open(2);
    const stop = new AbortController();
    const [one, two] = [builder.build(recipe, { signal: stop.signal }), builder.build(recipe)];
    expect(SlowWorker.all).toHaveLength(1);
    stop.abort();
    // The one who left hears of it at once, not when the house is done.
    await expect(one).rejects.toThrow();
    SlowWorker.all[0]!.answer();
    await expect(two).resolves.toEqual([]);
    expect(SlowWorker.all[0]!.asked).toHaveLength(1);
  });

  test('a hundred steps of a drag leave one house to build after the running one', async () => {
    const builder = open();
    let stop = new AbortController();
    const steps = Array.from({ length: 100 }, (_, index) => {
      stop.abort();
      stop = new AbortController();
      return builder.build({ ...recipe, width: 2 + index / 100 }, { signal: stop.signal }).then(() => index, () => null);
    });
    const [worker] = SlowWorker.all;
    worker!.answer();
    worker!.answer();
    expect((await Promise.all(steps)).filter((step) => step !== null)).toEqual([99]);
    expect(worker!.asked).toHaveLength(2);
    expect(worker!.terminate).not.toHaveBeenCalled();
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

  test.each(['startup', 'dispatch'])('recovers from synchronous %s failure for the same lighting request', async (failure) => {
    const replacement = new SlowWorker();
    let attempt = 0;
    const builder = createHouseBuilder({ createWorker: () => {
      if (attempt++) return replacement as unknown as Worker;
      if (failure === 'startup') throw Error('startup');
      const broken = new SlowWorker();
      broken.postMessage = () => { throw Error('dispatch'); };
      return broken as unknown as Worker;
    } });
    const request = { interior: true, bake: 'transport' } as const;
    await expect(builder.build(recipe, request)).rejects.toThrow(failure);
    const retry = builder.build(recipe, request);
    expect(replacement.asked).toHaveLength(1);
    replacement.answer();
    await expect(retry).resolves.toEqual([]);
    builder.dispose();
  });

  test('a failed transport response releases all subscribers and starts the queued fallback', async () => {
    const builder = open();
    const request = { interior: true, bake: 'transport' } as const;
    const pending = Promise.allSettled([builder.build(recipe, request), builder.build(recipe, request)]);
    const fallback = builder.build(recipe, { interior: true, bake: 'visible' });
    const broken = SlowWorker.all[0]!;
    broken.onmessageerror!();
    expect((await pending).map(item => item.status)).toEqual(['rejected', 'rejected']);
    const next = SlowWorker.all[1]!;
    broken.onerror?.({ preventDefault() {}, message: 'late error' });
    expect(next.asked[0]?.bake).toBe('visible');
    next.answer();
    await expect(fallback).resolves.toEqual([]);
    expect(broken.terminate).toHaveBeenCalledOnce();
    builder.dispose();
  });

  test('reuses distant levels across profiles but rebuilds near lighting in request order', async () => {
    const worker = new SlowWorker();
    const builder = createHouseBuilder({ createWorker: () => worker as unknown as Worker, memory: 1 });
    const near = { level: 'near', parts: [] } as unknown as HouseMesh;
    const far = { level: 'far', parts: [] } as unknown as HouseMesh;
    const visible = { levels: ['near', 'far'], interior: true, bake: 'visible' } as const;
    const original = builder.build(recipe, visible);
    worker.onmessage!({ data: { id: worker.asked[0]!.id, meshes: [near, far] } });
    await original;
    const transport = { ...visible, levels: ['far', 'near'], bake: 'transport' } as const;
    const upgraded = builder.build(recipe, transport);
    expect(worker.asked[1]?.levels).toEqual(['near']);
    const enhanced = { ...near };
    worker.onmessage!({ data: { id: worker.asked[1]!.id, meshes: [enhanced] } });
    const result = await upgraded;
    expect(result[0]).toBe(far);
    expect(result[1]).toBe(enhanced);
    expect((await builder.build(recipe, visible))[0]).toBe(near);
    expect((await builder.build(recipe, transport))[1]).toBe(enhanced);
    expect(worker.asked).toHaveLength(2);
    builder.dispose();
  });

  test('closing before a synchronous builder resumes skips generation', async () => {
    const builder = createHouseBuilder();
    const waiting = builder.build(recipe, { interior: true, bake: 'transport' });
    builder.dispose();
    await expect(waiting).rejects.toThrow('closed');
  });

  test('gives up its work when closed', async () => {
    const builder = open(2);
    const waiting = [1, 2, 2, 3].map((seed) => builder.build({ ...recipe, seed }));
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
