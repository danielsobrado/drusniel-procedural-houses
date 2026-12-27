import * as THREE from 'three/webgpu';
import { color, float, fract, hash, instanceIndex, length, mix, sin, smoothstep, uniform, uv } from 'three/tsl';

/** Metres of ground that one flame lights. */
const POOL = 4.6;
const HALO = 1.5;
/** How wide and tall a flame is at most, and how much of it is under the middle of the fire. */
const FLAME = { wide: 0.42, tall: 0.72, under: 0.16 };

export interface Fire { readonly x: number; readonly y: number; readonly z: number;
  /** 1 for a torch. */
  readonly size: number;
  /** Whether one sees it burn: a lantern's is behind glass. */
  readonly open: boolean }

/** Flames on torches and braziers, and after dark the light round them: a pool on the ground and a halo in the air. Three draws and no lamps. */
export class FireGlow {
  public readonly object = new THREE.Group();

  private readonly time = uniform(0);
  private readonly dark = uniform(0);
  private pools: THREE.InstancedMesh | null = null;
  private halos: THREE.InstancedMesh | null = null;
  private flames: THREE.InstancedMesh | null = null;
  private burning: readonly Fire[] = [];
  private fires: readonly Fire[] = [];
  private dusk = 0;

  /** Lights these fires and puts out all others. */
  public set(fires: readonly Fire[]): void {
    this.dispose();
    if (fires.length === 0) return;
    const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(POOL, 24).rotateX(-Math.PI / 2), this.material(0.5, 2), fires.length);
    const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(HALO, HALO), this.material(0.75, 2.6), fires.length);
    fires.forEach(({ x, y, z, size }, index) => {
      pools.setMatrixAt(index, new THREE.Matrix4().makeScale(size, 1, size).setPosition(x, 0.03, z));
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
    this.burning = fires.filter(({ open }) => open);
    if (this.burning.length > 0) {
      this.flames = new THREE.InstancedMesh(new THREE.PlaneGeometry(FLAME.wide, FLAME.tall).translate(0, FLAME.tall / 2 - FLAME.under, 0), this.flameMaterial(), this.burning.length);
      this.flames.name = 'fire-flames';
      this.flames.renderOrder = 5;
      this.flames.frustumCulled = false;
      this.object.add(this.flames);
    }
    this.setDusk(this.dusk);
  }

  /** 0 by day, 1 at night. */
  public setDusk(dusk: number): void {
    this.dusk = dusk;
    this.dark.value = Math.max(0, (dusk - 0.2) / 0.8);
    for (const light of [this.pools, this.halos]) if (light) light.visible = this.dark.value > 0;
  }

  /** Flickers, and turns flames and halos to the viewer. */
  public update(seconds: number, camera: THREE.Camera): void {
    this.time.value += seconds;
    const matrix = new THREE.Matrix4();
    if (this.flames) {
      const [turn, up] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0)];
      this.burning.forEach(({ x, y, z, size }, index) => {
        turn.setFromAxisAngle(up, Math.atan2(camera.position.x - x, camera.position.z - z));
        this.flames?.setMatrixAt(index, matrix.compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3().setScalar(size)));
      });
      this.flames.instanceMatrix.needsUpdate = true;
    }
    if (!this.halos?.visible) return;
    this.fires.forEach(({ x, y, z, size }, index) => this.halos?.setMatrixAt(index, matrix.compose(new THREE.Vector3(x, y, z), camera.quaternion, new THREE.Vector3().setScalar(size))));
    this.halos.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const mesh of [this.pools, this.halos, this.flames]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
      (mesh?.material as THREE.Material | undefined)?.dispose();
      mesh?.dispose();
    }
    this.pools = this.halos = this.flames = null;
    this.fires = this.burning = [];
  }

  /** Tongues that lick upward: broad and yellow at the foot, red and torn at the tips. */
  private flameMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.fog = false;
    const phase = hash(instanceIndex).mul(40);
    const up = uv().y;
    const wave = (often: number, fast: number) => sin(up.mul(often).sub(this.time.mul(fast)).add(phase));
    const across = uv().x.sub(0.5).add(wave(7, 6).mul(up).mul(0.09)).add(wave(17, 11).mul(up).mul(0.04));
    // Three tongues side by side, each as tall as it likes at the moment.
    const tongue = (at: number, tall: number, wide: number, fast: number) => {
      const top = sin(this.time.mul(fast).add(phase.mul(1.3 + at))).mul(0.12).add(tall);
      const high = up.div(top);
      const half = smoothstep(-0.25, 0.22, high).mul(high.oneMinus().max(0).pow(0.8)).mul(wide);
      return smoothstep(0, 0.07, half.sub(across.sub(at).abs()));
    };
    const body = tongue(0, 0.86, 0.24, 5.3).max(tongue(-0.17, 0.6, 0.15, 7.1)).max(tongue(0.18, 0.55, 0.15, 6.2));
    const heat = body.mul(smoothstep(0.85, 0.05, up));
    material.colorNode = mix(mix(color('#d8330a'), color('#ff8a1c'), smoothstep(0.1, 0.5, heat)), color('#ffe08a'), smoothstep(0.55, 1, heat)).mul(1.5);
    material.opacityNode = body.mul(0.9).mul(smoothstep(0, 0.12, up));
    return material;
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
