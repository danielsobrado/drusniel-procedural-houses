import type * as THREE from 'three/webgpu';
import { SurfaceBaker, surfacePreset, type BakedSurface } from 'procedural-texture-lab/surface';
import { bakeLayerTextures, type LayerTextures } from 'procedural-texture-lab/layers';
import type { Alone, GroundSurface } from '../src/engine/TownCompany';

/** Surfaces drawn on the graphics card, each once. */
export class Surfaces {
  private readonly baker: SurfaceBaker;
  private readonly known = new Map<string, Promise<BakedSurface>>();
  private layerTextures: Promise<LayerTextures> | null = null;

  public constructor(private readonly renderer: THREE.WebGPURenderer, private readonly alone: Alone) {
    this.baker = new SurfaceBaker(renderer);
  }

  public get layers(): Promise<LayerTextures> {
    return (this.layerTextures ??= this.alone(() => bakeLayerTextures(this.renderer, { size: 512 })));
  }

  public bake(id: string, size: number): Promise<BakedSurface> {
    const key = `${id}@${size}`;
    let baked = this.known.get(key);
    if (!baked) this.known.set(key, (baked = this.alone(() => this.baker.bake(surfacePreset(id as Parameters<typeof surfacePreset>[0]), { size, anisotropy: 8 }))));
    return baked;
  }

  public async ground(id: string): Promise<GroundSurface> {
    const { color, normal, tileMetres } = await this.bake(id, 1024);
    return { color, normal, metres: tileMetres };
  }
}
