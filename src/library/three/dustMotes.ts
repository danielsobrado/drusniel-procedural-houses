import { InstancedMesh, PlaneGeometry, type Material, type Object3D } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createMoteMaterial } from '../../kernel/materials/houseRooms.js';
import { HOUSE_SUN_SHAFTS, shaftUniforms, type SunShafts } from './sunShafts';

/** Specks of dust that float in the sunbeams, in one draw call. */
export interface DustMotes {
  readonly object: Object3D;
  /** Lets them float on. */
  drift(seconds: number): void;
  dispose(): void;
}

export function createDustMotes(shafts: SunShafts = HOUSE_SUN_SHAFTS, count = 420): DustMotes {
  const time = uniform(0);
  const geometry = new PlaneGeometry(2, 2);
  const material = createMoteMaterial(shaftUniforms(shafts) as never, time) as Material;
  const object = new InstancedMesh(geometry, material, count);
  object.name = 'dust-motes';
  object.frustumCulled = false;
  object.renderOrder = 3;
  return {
    object,
    drift(seconds) {
      time.value += seconds;
    },
    dispose() {
      object.removeFromParent();
      object.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
