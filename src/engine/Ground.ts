import * as THREE from 'three/webgpu';
import { FLAT_LAND, type Land } from '../app/land';
import { abs, float, length, max, mix, normalLocal, positionWorld, smoothstep, texture, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import { LAB, type GroundId, type Palette } from '../config/labConfig';
import { houseTextureUrl } from '../kernel/assets/assetUrl.js';
import { houseNoiseTexture } from '../kernel/materials/houseNoise.js';
import type { GroundSurface } from './TownCompany';

const RADIUS = 420;
/** Metres the wear map covers. */
const WEAR_SPAN = 180;
const WEAR_SIZE = 512;

/** Metres after which the scanned cobbles repeat. */
const COBBLES = 1 / 0.42;
const EVERYWHERE = 1e6;

function plain(red: number, green: number, blue: number): THREE.DataTexture {
  const map = new THREE.DataTexture(new Uint8Array([red, green, blue, 255]), 1, 1);
  map.needsUpdate = true;
  return map;
}

/** Surfaces of a town, and how far its paving goes. */
export interface TownGround {
  readonly earth: GroundSurface;
  readonly paving: GroundSurface;
  readonly reach: number;
  readonly land: GroundId;
}

/** Draws trodden earth where people walk: white is worn. Coordinates are metres. */
export type WearPainter = (context: CanvasRenderingContext2D) => void;

function landGeometry({ lines, heights }: NonNullable<Land['grid']>): THREE.BufferGeometry {
  const across = lines.length;
  const positions = new Float32Array(across * across * 3);
  const indices = new Uint32Array((across - 1) ** 2 * 6);
  let next = 0;
  for (let row = 0; row < across; row += 1) {
    for (let column = 0; column < across; column += 1) {
      const at = row * across + column;
      positions.set([lines[column] as number, heights[at] as number, lines[row] as number], at * 3);
      if (row === across - 1 || column === across - 1) continue;
      indices.set([at, at + across, at + 1, at + 1, at + across, at + across + 1], next);
      next += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  // The same attributes as the flat disc, so that one shader draws both.
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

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
  private readonly flat = plain(128, 128, 255);
  /** Not the same picture as `flat`: two nodes that begin with one texture would share it for good. */
  private readonly blank = plain(255, 255, 255);
  private readonly earthMap: THREE.TextureNode<'vec4'>;
  private readonly pavingMap: THREE.TextureNode<'vec4'>;
  private readonly reliefMap: THREE.TextureNode<'vec4'>;
  /** Repeats a metre of earth, paving and whichever of them is felt. */
  private readonly earthScale = uniform(1);
  private readonly pavingScale = uniform(1 / COBBLES);
  private readonly reliefScale = uniform(1);
  private readonly laid = uniform(0);
  private readonly pavedTo = uniform(EVERYWHERE);
  private land = FLAT_LAND;
  private town: TownGround | null = null;
  private look: { id: GroundId; snow: number; wet: number; palette: Palette | null } = { id: 'grass', snow: 0, wet: 0, palette: null };
  private readonly plain = new THREE.CircleGeometry(RADIUS, 72).rotateX(-Math.PI / 2);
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
    this.earthMap = texture(this.blank, at.mul(this.earthScale));
    this.pavingMap = texture(this.cobbles, at.mul(this.pavingScale));
    this.reliefMap = texture(this.flat, at.mul(this.reliefScale));
    const loam = mix(vec3(0.19, 0.125, 0.07), vec3(0.3, 0.215, 0.135), middle.mul(0.6).add(fine.mul(0.4)));
    const earth = mix(loam, this.earthMap.rgb.mul(middle.mul(0.5).add(0.75)), this.laid);
    const open = mix(this.first, this.second, smoothstep(0.3, 0.75, broad.mul(0.5).add(middle.mul(0.5)))).mul(fine.mul(0.5).add(0.75));
    const paving = this.cobbled.mul(smoothstep(this.pavedTo.add(3), this.pavedTo, length(at).add(middle.sub(0.5).mul(16))));
    const stones = this.pavingMap.rgb.mul(middle.mul(0.4).add(0.75));
    const paved = mix(open, stones, paving);
    // A bank sheds its snow and shows the earth it was cut from.
    const bank = smoothstep(0.975, 0.86, normalLocal.y.add(middle.sub(0.5).mul(0.1)).add(fine.sub(0.5).mul(0.05)));
    const bare = mix(paved, mix(earth, stones.mul(vec3(1, 0.93, 0.84)), paving.mul(0.6)), max(trodden.mul(0.9), bank.mul(0.75)));
    const lying = smoothstep(float(1).sub(this.snow), float(1.25).sub(this.snow), middle.mul(0.45).add(0.4).add(fine.sub(0.5).mul(trodden.mul(0.42).add(0.08))).sub(trodden.mul(0.2)).sub(bank.mul(0.3))).mul(smoothstep(0, 0.05, this.snow));
    const damp = mix(bare, bare.mul(0.55), this.wet);
    this.material.colorNode = mix(damp, vec3(0.8, 0.84, 0.9).mul(fine.mul(0.08).add(0.95)), lying);
    // Water stands where feet have pressed the earth down, not on a meadow.
    const puddle = smoothstep(0.62, 0.7, middle.sub(0.4).add(trodden.mul(0.46))).mul(this.wet);
    this.material.roughnessNode = mix(mix(float(0.97), float(0.62), this.wet), float(0.09), puddle.mul(lying.oneMinus()));
    this.material.metalnessNode = float(0);
    // Stones and ruts are felt where they show, and not under snow or water.
    const bump = this.reliefMap.xyz.mul(2).sub(1);
    const felt = this.laid.mul(max(paving, trodden)).mul(lying.mul(0.8).oneMinus()).mul(puddle.oneMinus());
    this.material.normalNode = transformNormalToView(vec3(bump.x.mul(felt), 0, bump.y.mul(felt)).add(normalLocal.mul(bump.z)).normalize()).normalize();

    this.mesh = new THREE.Mesh<THREE.BufferGeometry>(this.plain, this.material);
    this.mesh.name = 'ground';
    this.mesh.receiveShadow = true;
  }

  public setLook(id: GroundId, snow: number, wet: number, palette: Palette | null = null): void {
    this.look = { id, snow, wet, palette };
    const paved = id === 'cobble';
    const { town } = this;
    const open = paved && town ? town.land : id;
    const [color, second] = open === 'grass' && palette ? palette.grass : [LAB.grounds[open].color, LAB.grounds[open].second];
    this.first.value.set(color);
    this.second.value.set(second);
    this.cobbled.value = paved ? 1 : 0;
    const felt = paved ? town?.paving : town?.earth;
    this.reliefMap.value = felt?.normal ?? this.flat;
    this.reliefScale.value = 1 / (felt?.metres ?? 1);
    this.snow.value = snow;
    this.wet.value = wet;
  }

  /** Gives the ground its shape. */
  public setLand(land: Land): void {
    if (land === this.land) return;
    this.land = land;
    if (this.mesh.geometry !== this.plain) this.mesh.geometry.dispose();
    this.mesh.geometry = land.grid ? landGeometry(land.grid) : this.plain;
  }

  /** Dresses the ground for a town, or for none. */
  public setTown(town: TownGround | null): void {
    this.town = town;
    this.laid.value = town ? 1 : 0;
    this.pavedTo.value = town?.reach ?? EVERYWHERE;
    this.earthMap.value = town?.earth.color ?? this.blank;
    this.earthScale.value = 1 / (town?.earth.metres ?? 1);
    this.pavingMap.value = town?.paving.color ?? this.cobbles;
    this.pavingScale.value = 1 / (town?.paving.metres ?? COBBLES);
    this.setLook(this.look.id, this.look.snow, this.look.wet, this.look.palette);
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
    this.setLand(FLAT_LAND);
    this.plain.dispose();
    this.material.dispose();
    this.wear.dispose();
    this.cobbles.dispose();
    this.flat.dispose();
    this.blank.dispose();
  }
}
