import * as THREE from 'three/webgpu';
import { cameraPosition, float, hash, instanceIndex, length, mod, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';

const MOST = 9000;
/** Metres round the viewer in which it snows. */
const BOX = { wide: 46, high: 20 };

/** Flakes that fall round the viewer, wherever that is: one draw, moved on the graphics card. */
export class Snowfall {
  public readonly object: THREE.Sprite;

  private readonly time = uniform(0);
  private amount = 0;

  public constructor() {
    const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, color: '#ffffff' });
    const dice = (lane: number) => hash(instanceIndex.add(lane * MOST));
    const size = vec3(BOX.wide, BOX.high, BOX.wide);
    const sway = sin(this.time.mul(dice(4).mul(0.9).add(0.5)).add(dice(5).mul(6.28))).mul(0.35);
    const drift = vec3(this.time.mul(0.55).add(sway), this.time.mul(dice(3).mul(0.7).add(0.9)).negate(), this.time.mul(0.2).add(sway));
    const start = vec3(dice(0), dice(1), dice(2)).mul(size).add(drift);
    // The same flake comes in again on the far side when the viewer walks on.
    const around = mod(start.sub(cameraPosition), size).sub(size.mul(0.5));
    material.positionNode = cameraPosition.add(around);
    material.scaleNode = dice(6).mul(0.022).add(0.014);
    const round = smoothstep(0.5, 0.1, length(uv().sub(0.5)));
    const near = smoothstep(0.6, 2.2, length(around)).mul(smoothstep(BOX.wide * 0.5, BOX.wide * 0.32, length(around.xz)));
    material.opacityNode = round.mul(near).mul(float(0.85));
    this.object = new THREE.Sprite(material);
    this.object.name = 'snowfall';
    this.object.frustumCulled = false;
    this.object.visible = false;
    this.object.renderOrder = 5;
  }

  /** 0 for none, 1 for thick snow. */
  public set(amount: number): void {
    this.amount = amount;
    this.object.count = Math.round(MOST * amount);
    this.object.visible = amount > 0;
  }

  /** Moves on; true while it snows. */
  public update(seconds: number): boolean {
    if (this.amount <= 0) return false;
    this.time.value += seconds;
    return true;
  }

  public dispose(): void {
    this.object.material.dispose();
  }
}
