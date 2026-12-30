import { expect, test, vi } from 'vitest';
import { LightingDisplay } from '../../src/engine/lighting/LightingDisplay';
import type { LabStage } from '../../src/engine/LabStage';
import { initialProfile, selectLighting } from '../../src/engine/lighting/LightingPolicy';

const contact = vi.hoisted(() => ({ dispose: vi.fn(), render: vi.fn() }));
vi.mock('../../src/engine/lighting/ContactPass.js', () => ({ contactPass: () => contact }));

test('disposing cancels an outstanding contact import and releases an active pass once', async () => {
  const stage = { drawnWith: { backend: 'WebGPU' }, invalidate: vi.fn() } as unknown as LabStage;
  try {
    const first = new LightingDisplay(stage);
    const loading = first.apply('high');
    first.dispose();
    await loading;
    expect(first.loading).toBe(false);
    expect(stage.invalidate).toHaveBeenCalledOnce();
    const next = new LightingDisplay(stage);
    await next.apply('ultra');
    next.draw();
    expect(contact.render).toHaveBeenCalledOnce();
    next.dispose();
    next.dispose();
    expect(contact.dispose).toHaveBeenCalledOnce();
  } finally {
    selectLighting(initialProfile);
  }
});

test('only consecutive strained measurements pause contact shading', async () => {
  const stage = { drawnWith: { backend: 'WebGPU' }, invalidate: vi.fn() } as unknown as LabStage;
  const display = new LightingDisplay(stage);
  try {
    await display.apply('high');
    for (const strained of [true, false, true]) display.pressure(strained);
    expect(display.state.effective).toBe('high');
    display.pressure(true);
    expect(display.state.effective).toBe('balanced');
  } finally {
    display.dispose();
    selectLighting(initialProfile);
  }
});

test('failed passes restore the original scene, camera and lighting context', async () => {
  const { savePassState, restorePassState } = await import('../../src/engine/lighting/passState.js');
  const renderer = new Proxy(
    {
      contextNode: 'original',
      lighting: 'direct',
      xr: { enabled: true }
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => undefined) }
  );
  const stage = { renderer, scene: { name: 'lab', overrideMaterial: null }, camera: { layers: { mask: 1 } } };
  const saved = savePassState(stage);
  renderer.contextNode = 'contact';
  renderer.lighting = 'proxy';
  renderer.xr.enabled = false;
  stage.camera.layers.mask = 4;
  stage.scene.name = 'capture';
  restorePassState(stage, saved);
  expect(renderer.contextNode).toBe('original');
  expect(renderer.lighting).toBe('direct');
  expect(renderer.xr.enabled).toBe(true);
  expect(stage.camera.layers.mask).toBe(1);
  expect(stage.scene.name).toBe('lab');
});
