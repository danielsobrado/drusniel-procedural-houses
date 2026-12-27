import * as THREE from 'three/webgpu';
import { atan, color, float, fract, hash, instancedBufferAttribute, instanceIndex, length, mix, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';

/** Puffs over each fire, and how often in a second each comes again. */
const PUFFS = 22;
const PACE = 0.085;
/** Metres a puff climbs and drifts before it is gone. The wind is the one that drives the snow. */
const CLIMB = 6.5;
const DRIFT = [3.4, 1.3] as const;

export interface SmokeSource {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 1 for a chimney. */
  readonly size: number;
}

/** Smoke over chimneys and fires: soft puffs in one draw, moved on the graphics card. */
export class Smoke {
  public readonly object = new THREE.Group();

  private readonly time = uniform(20);
  private readonly dark = uniform(0);
  private sprite: THREE.Sprite | null = null;

  /** Lets these smoke and no others. */
  public set(sources: readonly SmokeSource[]): void {
    this.dispose();
    if (sources.length === 0) return;
    const roots = new Float32Array(sources.length * PUFFS * 4);
    sources.forEach(({ x, y, z, size }, index) => {
      for (let puff = 0; puff < PUFFS; puff += 1) roots.set([x, y, z, size], (index * PUFFS + puff) * 4);
    });
    this.sprite = new THREE.Sprite(this.material(new THREE.InstancedBufferAttribute(roots, 4)));
    this.sprite.name = 'smoke';
    this.sprite.count = sources.length * PUFFS;
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = 4;
    this.object.add(this.sprite);
  }

  /** 0 by day, 1 at night. */
  public setDusk(dusk: number): void {
    this.dark.value = dusk;
  }

  public update(seconds: number): void {
    this.time.value += seconds;
  }

  public dispose(): void {
    this.sprite?.removeFromParent();
    this.sprite?.material.dispose();
    this.sprite = null;
  }

  private material(roots: THREE.InstancedBufferAttribute): THREE.SpriteNodeMaterial {
    const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const root = instancedBufferAttribute(roots, 'vec4') as unknown as ReturnType<typeof vec3> & { w: ReturnType<typeof float> };
    const dice = (lane: number) => hash(instanceIndex.add(lane * 8192));
    const chimney = hash(instanceIndex.div(PUFFS).add(77));
    const age = fract(this.time.mul(PACE).add(float(instanceIndex.mod(PUFFS)).add(dice(0).mul(0.8)).div(PUFFS)).add(chimney));
    const size = root.w;
    // It rises fast while it is hot, then the wind takes it.
    const blown = age.pow(1.6);
    const curl = sin(age.mul(7).add(chimney.mul(20))).mul(age).mul(0.5);
    const way = vec3(blown.mul(DRIFT[0]).add(curl), age.pow(0.75).mul(CLIMB), blown.mul(DRIFT[1]).sub(curl)).add(vec3(dice(1).sub(0.5), 0, dice(2).sub(0.5)).mul(age).mul(0.9));
    material.positionNode = root.xyz.add(way.mul(size));
    material.scaleNode = age.pow(0.8).mul(2.5).add(0.42).mul(size).mul(dice(3).mul(0.5).add(0.75));
    // A puff is no disc: its edge is lobed, each its own way.
    const at = uv().sub(0.5);
    const round = atan(at.y, at.x);
    const lobes = sin(round.mul(3).add(dice(4).mul(6.28))).mul(0.05).add(sin(round.mul(5).add(dice(5).mul(6.28))).mul(0.03));
    const soft = smoothstep(0.5, 0.02, length(vec2(at.x, at.y)).add(lobes.mul(length(at).mul(2))));
    const life = smoothstep(0, 0.06, age).mul(age.oneMinus().pow(1.5));
    material.colorNode = mix(mix(color('#6f6e6e'), color('#a3a7ab'), smoothstep(0, 0.5, age)), color('#4a6496'), this.dark);
    material.opacityNode = soft.mul(life).mul(0.62);
    return material;
  }
}
