import * as THREE from 'three/webgpu';
import { abs, float, max, mix, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { LAB, type GroundId } from '../config/labConfig';
import { houseTextureUrl } from '../kernel/assets/assetUrl.js';
import { houseNoiseTexture } from '../kernel/materials/houseNoise.js';

const RADIUS = 420;
/** Metres the wear map covers. */
const WEAR_SPAN = 180;
const WEAR_SIZE = 512;

/** Draws trodden earth where people walk: white is worn. Coordinates are metres. */
export type WearPainter = (context: CanvasRenderingContext2D) => void;

/** The land a house stands on, with paths worn into it. */
export class Ground {
  public readonly mesh: THREE.Mesh;

  private readonly first = uniform(new THREE.Color());
  private readonly second = uniform(new THREE.Color());
  private readonly cobbled = uniform(0);
  private readonly snow = uniform(0);
  private readonly wet = uniform(0);
  private readonly canvas = document.createElement('canvas');
  private readonly wear: THREE.CanvasTexture;
  private readonly cobbles: THREE.Texture;
  private readonly material = new THREE.MeshStandardNodeMaterial();

  public constructor(onLoaded: () => void) {
    this.canvas.width = this.canvas.height = WEAR_SIZE;
    this.wear = new THREE.CanvasTexture(this.canvas);
    this.paint(() => undefined);
    this.wear.colorSpace = THREE.NoColorSpace;
    this.cobbles = new THREE.TextureLoader().load(houseTextureUrl('settlement/cobble-grey-color.webp'), onLoaded);
    this.cobbles.colorSpace = THREE.SRGBColorSpace;
    this.cobbles.wrapS = this.cobbles.wrapT = THREE.RepeatWrapping;
    this.cobbles.anisotropy = 8;

    const noise = houseNoiseTexture() as THREE.Texture;
    const at = positionWorld.xz;
    const broad = texture(noise, at.mul(0.011)).r;
    const middle = texture(noise, at.mul(0.07)).g;
    const fine = texture(noise, at.mul(0.43)).b;
    const inside = smoothstep(WEAR_SPAN / 2, WEAR_SPAN / 2 - 4, max(abs(at.x), abs(at.y)));
    const map = texture(this.wear, vec2(at.x, at.y.negate()).div(WEAR_SPAN).add(0.5)).r.mul(inside);
    const trodden = smoothstep(0.28, 0.62, map.add(middle.sub(0.5).mul(0.5)).add(fine.sub(0.5).mul(0.2)));
    const earth = mix(vec3(0.19, 0.125, 0.07), vec3(0.3, 0.215, 0.135), middle.mul(0.6).add(fine.mul(0.4)));
    const open = mix(this.first, this.second, smoothstep(0.3, 0.75, broad.mul(0.5).add(middle.mul(0.5)))).mul(fine.mul(0.5).add(0.75));
    const stones = texture(this.cobbles, at.mul(0.42)).rgb.mul(middle.mul(0.4).add(0.75));
    const paved = mix(open, stones, this.cobbled);
    const bare = mix(paved, mix(earth, stones.mul(vec3(1, 0.93, 0.84)), this.cobbled.mul(0.6)), trodden.mul(0.9));
    const lying = smoothstep(float(1).sub(this.snow), float(1.25).sub(this.snow), middle.mul(0.45).add(0.4).sub(trodden.mul(0.22))).mul(smoothstep(0, 0.05, this.snow));
    const damp = mix(bare, bare.mul(0.55), this.wet);
    this.material.colorNode = mix(damp, vec3(0.8, 0.84, 0.9).mul(fine.mul(0.08).add(0.95)), lying);
    // Water stands where feet have pressed the earth down, not on a meadow.
    const puddle = smoothstep(0.62, 0.7, middle.sub(0.4).add(trodden.mul(0.46))).mul(this.wet);
    this.material.roughnessNode = mix(mix(float(0.97), float(0.62), this.wet), float(0.09), puddle.mul(lying.oneMinus()));
    this.material.metalnessNode = float(0);

    const geometry = new THREE.CircleGeometry(RADIUS, 72).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'ground';
    this.mesh.receiveShadow = true;
  }

  public setLook(id: GroundId, snow: number, wet: number): void {
    const { color, second } = LAB.grounds[id];
    this.first.value.set(color);
    this.second.value.set(second);
    this.cobbled.value = id === 'cobble' ? 1 : 0;
    this.snow.value = snow;
    this.wet.value = wet;
  }

  /** Wears the ground down afresh. */
  public paint(painter: WearPainter): void {
    const context = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#000';
    context.fillRect(0, 0, WEAR_SIZE, WEAR_SIZE);
    const scale = WEAR_SIZE / WEAR_SPAN;
    context.setTransform(scale, 0, 0, scale, WEAR_SIZE / 2, WEAR_SIZE / 2);
    context.fillStyle = context.strokeStyle = '#fff';
    context.lineCap = context.lineJoin = 'round';
    painter(context);
    this.wear.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.wear.dispose();
    this.cobbles.dispose();
  }
}
