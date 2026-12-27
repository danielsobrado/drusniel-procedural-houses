import * as THREE from 'three/webgpu';
import { float, fract, hash, instanceIndex, length, sin, smoothstep, uniform, uv } from 'three/tsl';

/** Metres of ground that one flame lights. */
const POOL = 4.6;
const HALO = 1.5;

export interface Fire { readonly x: number; readonly y: number; readonly z: number }

/** Warm light round torches and lanterns after dark: a pool on the ground and a halo in the air. Two draws and no lamps. */
export class FireGlow {
  public readonly object = new THREE.Group();

  private readonly time = uniform(0);
  private readonly dark = uniform(0);
  private pools: THREE.InstancedMesh | null = null;
  private halos: THREE.InstancedMesh | null = null;
  private fires: readonly Fire[] = [];

  /** Lights these fires and puts out all others. */
  public set(fires: readonly Fire[]): void {
    this.dispose();
    if (fires.length === 0) return;
    const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(POOL, 24).rotateX(-Math.PI / 2), this.material(0.5, 2), fires.length);
    const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(HALO, HALO), this.material(0.75, 2.6), fires.length);
    fires.forEach(({ x, y, z }, index) => {
      pools.setMatrixAt(index, new THREE.Matrix4().makeTranslation(x, 0.03, z));
      halos.setMatrixAt(index, new THREE.Matrix4().makeTranslation(x, y, z));
    });
    pools.name = 'fire-pools';
    halos.name = 'fire-halos';
    pools.renderOrder = 3;
    halos.renderOrder = 4;
    this.fires = fires;
    this.pools = pools;
    this.halos = halos;
    this.object.add(pools, halos);
  }

  /** 0 by day, 1 at night. */
  public setDusk(dusk: number): void {
    this.dark.value = Math.max(0, (dusk - 0.2) / 0.8);
    this.object.visible = this.dark.value > 0;
  }

  /** Flickers, and turns the halos to the viewer. */
  public update(seconds: number, camera: THREE.Camera): void {
    this.time.value += seconds;
    if (!this.halos || !this.object.visible) return;
    const matrix = new THREE.Matrix4();
    const one = new THREE.Vector3(1, 1, 1);
    this.fires.forEach(({ x, y, z }, index) => this.halos?.setMatrixAt(index, matrix.compose(new THREE.Vector3(x, y, z), camera.quaternion, one)));
    this.halos.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const mesh of [this.pools, this.halos]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
      (mesh?.material as THREE.Material | undefined)?.dispose();
      mesh?.dispose();
    }
    this.pools = this.halos = null;
    this.fires = [];
  }

  private material(strength: number, falloff: number): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ff8a34' });
    material.fog = false;
    const phase = hash(instanceIndex).mul(20);
    const flicker = sin(this.time.mul(7).add(phase)).mul(0.07).add(sin(this.time.mul(17).add(phase.mul(1.7))).mul(0.05)).add(fract(phase).mul(0.15)).add(0.85);
    const near = smoothstep(0.5, 0, length(uv().sub(0.5))).pow(float(falloff));
    material.opacityNode = near.mul(strength).mul(this.dark).mul(flicker);
    return material;
  }
}
