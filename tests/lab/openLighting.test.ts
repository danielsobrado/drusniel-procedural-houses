import { test, expect, vi } from 'vitest';
import { Group, Scene } from 'three/webgpu';
import type { LabStage } from '../../src/engine/LabStage';
import type { HouseBuilder } from '../../src/library/three';
import type { HouseMesh } from '../../src/library/HouseMesh';
import { OpenHouses, type Visitable } from '../../src/engine/OpenHouses';

const disposed = vi.hoisted(() => vi.fn());
vi.mock('../../src/library/collision', () => ({ createHouseWalkMap: () => ({}) }));
vi.mock('../../src/library/three/index', () => ({
  createHouseObject: (_recipe: unknown, meshes: HouseMesh[]) => ({ object: new Group(), meshes, dispose: () => disposed(meshes[0]) })
}));

test.each([false, true])('the doorway opens before optional lighting and rejects late work after closing (%s)', async (close) => {
  const mesh = () => ({ interior: { rooms: [{ floor: 0, bounds: [-1, -1, 1, 1] }] } }) as unknown as HouseMesh;
  const base = mesh(),
    enhanced = mesh();
  let finish!: (value: HouseMesh[]) => void;
  const deferred = new Promise<HouseMesh[]>((resolve) => {
    finish = resolve;
  });
  const build = vi.fn().mockResolvedValueOnce([base]).mockReturnValueOnce(deferred);
  const stage = {
    scene: new Scene(),
    bake: 'visible',
    lightJobs: new Set(),
    lightStats: { failures: 0 },
    invalidate: vi.fn(),
    display: { changed: vi.fn() },
    prepare: vi.fn().mockResolvedValue(undefined)
  };
  const house = { design: 'a', object: { visible: true }, shut: { x: 0, z: 0, yaw: 0, reach: 1 } } as unknown as Visitable;
  const changed = vi.fn(),
    error = vi.fn();
  const houses = new OpenHouses(stage as unknown as LabStage, { build } as unknown as HouseBuilder, [house], [], changed, error);
  houses.visit(2, 0);
  await vi.waitFor(() => expect(build).toHaveBeenCalledTimes(2));
  expect(houses.entries[0]?.mesh).toBe(base);
  expect(stage.lightJobs.size).toBe(1);
  if (close) houses.visit(100, 0);
  finish([enhanced]);
  await vi.waitFor(() => expect(stage.lightJobs.size).toBe(0));
  expect(houses.entries[0]?.mesh).toBe(close ? undefined : enhanced);
  expect(house.object.visible).toBe(close);
  expect(changed).toHaveBeenCalledTimes(close ? 1 : 2);
  expect(error).not.toHaveBeenCalled();
  houses.dispose();
  expect(stage.scene.children).toHaveLength(0);
});

test('closing during shader preparation retains shared geometry until compilation settles', async () => {
  const mesh = { interior: { rooms: [{}] } };
  const enhanced = { ...mesh };
  const build = vi.fn().mockResolvedValueOnce([mesh]).mockResolvedValueOnce([enhanced]);
  let finish!: () => void;
  const compiling = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stage = {
    scene: new Scene(),
    bake: 'visible',
    lightJobs: new Set(),
    lightStats: { failures: 0 },
    invalidate: vi.fn(),
    display: { changed: vi.fn() },
    prepare: vi.fn().mockResolvedValueOnce(undefined).mockReturnValueOnce(compiling)
  };
  const house = { design: 'a', object: { visible: true }, shut: { x: 0, z: 0, yaw: 0, reach: 1 } } as unknown as Visitable;
  disposed.mockClear();
  const changed = vi.fn();
  const houses = new OpenHouses(stage as unknown as LabStage, { build } as unknown as HouseBuilder, [house], [], changed, vi.fn());
  houses.visit(2, 0);
  await vi.waitFor(() => expect(stage.prepare).toHaveBeenCalledTimes(2));
  houses.dispose();
  expect(house.object.visible).toBe(true);
  expect(disposed).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(() => expect(stage.lightJobs.size).toBe(0));
  expect(disposed).toHaveBeenCalledTimes(2);
  expect(changed).toHaveBeenCalledOnce();
});
