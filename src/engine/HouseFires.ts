import * as THREE from 'three/webgpu';
import type { HouseMesh } from '../library/index';
import { FireGlow, type Fire } from './FireGlow';
import type { LabStage } from './LabStage';
import { Smoke, type SmokeSource } from './Smoke';

/** Where a house stands: x, z, the ground there, and its turn. */
export interface Stand { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }

/** The fires that burn on a design, and the smoke that rises from them. */
export function firesOf({ fires }: HouseMesh, { x, y, z, yaw }: Stand): { readonly burning: readonly Fire[]; readonly smoking: readonly SmokeSource[] } {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const placed = fires.map((fire) => ({ ...fire, x: x + fire.x * cos + fire.z * sin, y: y + fire.y, z: z - fire.x * sin + fire.z * cos }));
  return {
    burning: placed.filter(({ size }) => size > 0),
    smoking: placed.filter(({ smoke }) => smoke > 0).map(({ x: u, y: up, z: v, size, smoke }) => ({ x: u, y: up + (size > 0 ? 0.3 : 0), z: v, size: smoke }))
  };
}

/** Lit fires of the one design on the stage. A house without any stays a still picture, and costs nothing while nobody touches it. */
export class HouseFires {
  public readonly object = new THREE.Group();

  private readonly glow = new FireGlow();
  private readonly smoke = new Smoke();

  public constructor(private readonly stage: LabStage) {
    this.object.add(this.glow.object, this.smoke.object);
  }

  public light(mesh: HouseMesh): void {
    const { burning, smoking } = firesOf(mesh, { x: 0, y: 0, z: 0, yaw: 0 });
    const lit = mesh.fires.length > 0;
    this.glow.set(burning, undefined, [{parts: mesh.parts,x:0,y:0,z:0,yaw:0}]);
    this.smoke.set(lit ? [...smoking, ...mesh.chimneys.map(([x, y, z]) => ({ x, y, z, size: 0.8 }))] : []);
    this.setDusk();
    if (lit) this.stage.tasks.add(this.burn);
    else this.stage.tasks.delete(this.burn);
  }

  public setDusk(): void {
    this.glow.setDusk(this.stage.weather.dusk);
    this.smoke.setDusk(this.stage.weather.dusk);
  }

  private readonly burn = (seconds: number): boolean => {
    if (!this.object.visible || !this.object.parent?.visible) return false;
    const { still, camera } = this.stage;
    this.glow.update(still ? 0 : seconds, camera);
    this.smoke.update(still ? 0 : seconds);
    return !still;
  };
}
