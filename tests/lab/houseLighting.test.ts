import { expect, test, vi } from 'vitest';
import { Group, Scene } from 'three/webgpu';
import { HouseScene } from '../../src/engine/HouseScene';
import type { LabStage } from '../../src/engine/LabStage';
import type { HouseBuilder } from '../../src/library/three';
import type { HouseRecipe } from '../../src/library';

const binding = vi.hoisted(() => ({ dispose: vi.fn() }));
const release = vi.hoisted(() => vi.fn());
vi.mock('../../src/engine/lighting/RoomBinding', () => ({ bindRoom: () => binding }));
vi.mock('../../src/library/collision', () => ({ createHouseWalkMap: () => ({}) }));
vi.mock('../../src/library/index', () => ({ createFootprint: () => ({}) }));
vi.mock('../../src/library/three/index', () => ({
  createHouseObject: (recipe: unknown, meshes: unknown[]) => ({ recipe, meshes, object: new Group(), materials: [], dispose: release }),
  createGroundContact: () => ({ mesh: new Group(), dispose: vi.fn() }),
  createSunShafts: () => ({ aim: vi.fn(), clear: vi.fn() })
}));
vi.mock('../../src/engine/HouseFires', () => ({
  HouseFires: class {
    object = new Group();
    light = vi.fn();
    setDusk = vi.fn();
  }
}));
vi.mock('../../src/engine/SketchView', () => ({
  SketchView: class {
    group = new Group();
    clear = vi.fn();
  }
}));

test('open arches share furnishing, free failed preparation and allow retry', async () => {
  const stage = {
    scene: new Scene(),
    still: true,
    bake: 'transport',
    invalidate: vi.fn(),
    prepare: vi.fn().mockRejectedValueOnce(new Error('compile')).mockResolvedValue(undefined)
  };
  const recipe = { edits: { cuts: [{ kind: 'arch' }] } } as unknown as HouseRecipe;
  const build = vi.fn().mockResolvedValue([{ interior: { rooms: [{}] } }]);
  const scene = new HouseScene(stage as unknown as LabStage, { build } as unknown as HouseBuilder);
  await scene.show(recipe, 'near', 'first');
  const first = scene.furnish();
  expect(scene.furnish()).toBe(first);
  await expect(first).rejects.toThrow('compile');
  expect(release).toHaveBeenCalledOnce();
  expect(binding.dispose).toHaveBeenCalledOnce();
  expect(scene.object?.object.visible).toBe(true);
  await Promise.all([scene.furnish(), scene.furnish()]);
  expect(scene.object?.object.visible).toBe(false);
  expect(build).toHaveBeenCalledTimes(3);
  await scene.show(recipe, 'near', 'second');
  expect(binding.dispose).toHaveBeenCalledTimes(2);
});

test('a profile switch during compilation cannot replace the newer room', async () => {
  vi.clearAllMocks();
  let finish!: () => void;
  const compiling = new Promise<void>((resolve) => { finish = resolve; });
  const stage = {
    scene: new Scene(), still: true, bake: 'transport', invalidate: vi.fn(),
    prepare: vi.fn().mockReturnValueOnce(compiling).mockResolvedValue(undefined)
  };
  const recipe = { edits: { cuts: [{ kind: 'arch' }] } } as unknown as HouseRecipe;
  const build = vi.fn().mockResolvedValue([{ interior: { rooms: [{}] } }]);
  const scene = new HouseScene(stage as unknown as LabStage, { build } as unknown as HouseBuilder);
  await scene.show(recipe, 'near', 'first');
  const old = scene.furnish();
  await vi.waitFor(() => expect(stage.prepare).toHaveBeenCalledOnce());
  stage.bake = 'visible';
  await scene.show(recipe, 'near', 'second');
  await scene.furnish();
  expect(build.mock.calls.at(-1)?.[1].bake).toBe('visible');
  expect(scene.object?.object.visible).toBe(false);
  const drawCount = stage.invalidate.mock.calls.length;
  finish();
  await old;
  expect(stage.invalidate).toHaveBeenCalledTimes(drawCount);
  expect(binding.dispose).toHaveBeenCalledOnce();
});
