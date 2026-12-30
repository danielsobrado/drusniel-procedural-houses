import type * as THREE from 'three/webgpu';
import { townsfolk } from '@drusniel/procedural-npc/presets';
import { createNpcBuilder, type NpcObject } from '@drusniel/procedural-npc/three';

export interface ScalePersonHandle {
  readonly object: NpcObject;
  update(seconds: number): void;
  hold(): void;
  dispose(): void;
}

/** Builds a single full-detail NPC Lab villager off the main thread for the house scale figure. */
export async function createScalePerson(renderer: THREE.WebGPURenderer): Promise<ScalePersonHandle> {
  const builder = createNpcBuilder({
    createWorker: () => new Worker(new URL('./npc.worker.ts', import.meta.url), { type: 'module' }),
    workers: 1,
    cacheBytes: 24e6
  });
  const [recipe] = townsfolk('house-lab-scale', 'lumeshire', 1);
  if (!recipe) throw new Error('No scale person recipe available.');
  try {
    const npc = await builder.build(recipe, {
      level: 'near',
      materialMode: 'hybrid',
      materialOwner: renderer,
      castShadow: true,
      receiveShadow: true
    }) as NpcObject;
    npc.play({ clip: 'idle' });
    npc.hold('idle', 0.2);
    return {
      object: npc,
      update: (seconds) => npc.update(seconds),
      hold: () => npc.hold('idle', 0.2),
      dispose: () => npc.dispose()
    };
  } finally {
    builder.dispose();
  }
}
