import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, distance, float, fract, mix, normalGeometry, positionGeometry, sin, smoothstep, step, texture, transformNormalToView, uniform, vec3 } from 'three/tsl';
import { FLAT_LAND, type Land } from '../app/land';
import { seededRandom } from '../app/villageLayout';
import type { Palette } from '../config/labConfig';
import { houseNoiseTexture } from '../kernel/materials/houseNoise.js';
import { GRASS_BLEND, GRASS_REACHES, GrassCells, TUFT } from './grassCells';

const MOST = 185000;
const PETAL_MOST = 34000;
const SPIKE_MOST = 11500;
const FLOWER_REACH = 54;
const OWN_GREENS = ['#4d5433', '#968a50'] as const;
const OWN_BLOOMS = ['#d8cba6', '#75657a'] as const;

interface TuftKind {
  readonly blades: number;
  /** Half a blade's width at its root, in metres before scaling: fewer blades are wider, and cover as much. */
  readonly half: number;
  /** Vertical segments along each blade (1 = single triangle, 2–3 = curved arch). */
  readonly segments: 1 | 2 | 3;
}

/** From the nearest to the farthest. */
const KINDS: readonly TuftKind[] = [
  { blades: 13, half: 0.025, segments: 3 },
  { blades: 8, half: 0.042, segments: 2 },
  { blades: 5, half: 0.064, segments: 1 }
];

type Vec3 = readonly [number, number, number];

interface BloomModel {
  readonly positions: number[];
  readonly normals?: number[];
  /** 0 = stem/leaf, 0.5 = blossom centre, 0.65..1 = florets/petals. */
  readonly part: number[];
}

function pushTri(model: BloomModel, part: number, a: Vec3, b: Vec3, c: Vec3, na?: Vec3, nb?: Vec3, nc?: Vec3): void {
  model.positions.push(...a, ...b, ...c);
  if (model.normals) {
    model.normals.push(...(na ?? [0, 1, 0]), ...(nb ?? [0, 1, 0]), ...(nc ?? [0, 1, 0]));
  }
  model.part.push(part, part, part);
}

/** One tuft: lush clusters of slender arching blades spread over an organic patch. */
function tuftGeometry({ blades, half, segments }: TuftKind): THREE.InstancedBufferGeometry {
  const random = seededRandom(5 + blades);
  const positions: number[] = [];
  const bladeT: number[] = [];
  const stops = segments === 3 ? [0, 0.36, 0.72, 1] : segments === 2 ? [0, 0.52, 1] : [0, 1];
  for (let blade = 0; blade < blades; blade += 1) {
    const turn = (blade / blades) * Math.PI * 2 + (random() - 0.5) * 0.75;
    const face = turn + (random() - 0.5) * 1.1;
    const [rx, rz] = [Math.cos(turn), Math.sin(turn)];
    const [fx, fz] = [Math.cos(face), Math.sin(face)];
    const [sx, sz] = [-fz, fx];
    const root = 0.03 + Math.sqrt(random()) * 0.4;
    const lean = 0.18 + random() * 0.28;
    const tall = 0.52 + random() * 0.72;
    const widthScale = 0.84 + random() * 0.34;
    const at = (t: number, side: number): Vec3 => {
      const bend = lean * t * t;
      const archY = tall * (t - 0.18 * t * t * t);
      return [rx * root + fx * bend + sx * side, archY, rz * root + fz * bend + sz * side];
    };
    const push = (p: Vec3, t: number): void => {
      positions.push(...p);
      bladeT.push(t);
    };
    for (let s = 0; s < stops.length - 1; s += 1) {
      const t0 = stops[s] as number;
      const t1 = stops[s + 1] as number;
      const w0 = half * widthScale * (1 - t0 * t0 * 0.74);
      if (s === stops.length - 2) {
        push(at(t0, -w0), t0);
        push(at(t0, w0), t0);
        push(at(t1, 0), t1);
      } else {
        const w1 = half * widthScale * (1 - t1 * t1 * 0.74);
        const [a, b, c, d] = [at(t0, -w0), at(t0, w0), at(t1, -w1), at(t1, w1)];
        push(a, t0);
        push(b, t0);
        push(c, t1);
        push(c, t1);
        push(b, t0);
        push(d, t1);
      }
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('blade', new THREE.Float32BufferAttribute(bladeT, 1));
  geometry.instanceCount = 0;
  return geometry;
}

const PETAL_HEAD_Y = 0.68;

/** Single plump cupped 5-petal rosette blossom (15 tris: 5-tri warm center cup + 5 broad 2-tri overlapping obovate petals). */
function petalDriftGeometry(): THREE.InstancedBufferGeometry {
  const model: BloomModel = { positions: [], normals: [], part: [] };
  const y = PETAL_HEAD_Y;
  const baseR = 0.32;
  const center: Vec3 = [0, y, 0];
  const up: Vec3 = [0, 1, 0];
  // Warm cream-gold center cup (5-sided disc).
  const coreR = baseR * 0.27;
  for (let p = 0; p < 5; p += 1) {
    const a0 = 0.18 + (p / 5) * Math.PI * 2;
    const a1 = 0.18 + ((p + 1) / 5) * Math.PI * 2;
    const c0: Vec3 = [Math.cos(a0) * coreR, y + 0.022, Math.sin(a0) * coreR];
    const c1: Vec3 = [Math.cos(a1) * coreR, y + 0.022, Math.sin(a1) * coreR];
    pushTri(model, 0.42, center, c1, c0, up, up, up);
  }
  // 5 broad, overlapping, cupped obovate petals of 2 tris each (half-angle ±0.68 rad > π/5 so adjacent petals overlap with zero star gaps).
  for (let p = 0; p < 5; p += 1) {
    const a = 0.18 + (p / 5) * Math.PI * 2;
    const r = baseR * (0.93 + ((p * 37) % 11) * 0.014);
    const yOff = y + p * 0.003;
    const base: Vec3 = [Math.cos(a) * r * 0.14, yOff + 0.012, Math.sin(a) * r * 0.14];
    const left: Vec3 = [Math.cos(a - 0.68) * r * 0.78, yOff + r * 0.25, Math.sin(a - 0.68) * r * 0.78];
    const right: Vec3 = [Math.cos(a + 0.68) * r * 0.78, yOff + r * 0.25, Math.sin(a + 0.68) * r * 0.78];
    const tip: Vec3 = [Math.cos(a) * r * 1.02, yOff + r * 0.35, Math.sin(a) * r * 1.02];
    const nLeft = radialNormal(left[0], left[2], 0, 2.2);
    const nRight = radialNormal(right[0], right[2], 0, 2.2);
    const nTip = radialNormal(tip[0], tip[2], 0, 2.0);
    pushTri(model, 0.78, base, right, left, up, nRight, nLeft);
    pushTri(model, 0.96, left, right, tip, nLeft, nRight, nTip);
  }
  return bloomBuffer(model);
}

function radialNormal(vx: number, vz: number, centerX: number, upBias: number): Vec3 {
  const dx = vx - centerX;
  const dz = vz;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1e-4) return [0, 1, 0];
  const nx = dx / horiz;
  const nz = dz / horiz;
  const len = Math.hypot(nx, upBias, nz);
  return [nx / len, upBias / len, nz / len];
}

/** Airy lupine/salvia raceme: distinct spaced blossom buds in staggered whorls with visible air gaps along a slender stem. */
function spikeGeometry(): THREE.InstancedBufferGeometry {
  const model: BloomModel = { positions: [], normals: [], part: [] };
  const tiers = 7;
  for (let tier = 0; tier < tiers; tier += 1) {
    const t = tier / (tiers - 1);
    const y = 0.36 + t * 0.80;
    const stemR = 0.026 * (1 - t * 0.45);
    const reach = 0.135 * (1 - t * 0.48);
    const budH = 0.086 * (1 - t * 0.24);
    const budW = 0.044 * (1 - t * 0.34);
    const shade = 0.52 + t * 0.48;
    const swayX = Math.sin(t * 1.7) * 0.032;
    const buds = tier >= 5 ? 3 : 4;
    for (let side = 0; side < buds; side += 1) {
      const a = (side / buds) * Math.PI * 2 + tier * 1.18;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      const [px, pz] = [-sa, ca];
      const by = y + ((side % 2) - 0.5) * 0.024;
      const midR = stemR + (reach - stemR) * 0.62;
      const inner: Vec3 = [swayX + ca * stemR, by, sa * stemR];
      const belly: Vec3 = [swayX + ca * reach, by + budH * 0.44, sa * reach];
      const left: Vec3 = [swayX + ca * midR + px * budW, by + budH * 0.50, sa * midR + pz * budW];
      const right: Vec3 = [swayX + ca * midR - px * budW, by + budH * 0.50, sa * midR - pz * budW];
      const tip: Vec3 = [swayX + ca * (reach * 0.86), by + budH, sa * (reach * 0.86)];
      const nInner = radialNormal(inner[0], inner[2], swayX, -0.10);
      const nBelly = radialNormal(belly[0], belly[2], swayX, 0.16);
      const nLeft = radialNormal(left[0], left[2], swayX, 0.30);
      const nRight = radialNormal(right[0], right[2], swayX, 0.30);
      const nTip = radialNormal(tip[0], tip[2], swayX, 0.68);
      // Distinct plump rounded floret bud separated by air gaps from its neighbors.
      pushTri(model, shade * 0.72, inner, left, belly, nInner, nLeft, nBelly);
      pushTri(model, shade * 0.70, inner, belly, right, nInner, nBelly, nRight);
      pushTri(model, shade, left, tip, belly, nLeft, nTip, nBelly);
      pushTri(model, shade * 0.94, belly, tip, right, nBelly, nTip, nRight);
    }
  }
  // Delicate pointed crown bud at the raceme tip.
  const topSwayX = Math.sin(1.7) * 0.032;
  const crownTop: Vec3 = [topSwayX, 1.33, 0];
  pushTri(model, 0.98, [topSwayX - 0.028, 1.21, 0], [topSwayX + 0.028, 1.21, 0], crownTop, [-0.55, 0.84, 0], [0.55, 0.84, 0], [0, 1, 0]);
  pushTri(model, 0.98, [topSwayX, 1.21, -0.028], [topSwayX, 1.21, 0.028], crownTop, [0, 0.84, -0.55], [0, 0.84, 0.55], [0, 1, 0]);
  // Slender visible green stem running through the raceme + two fine basal leaves.
  pushTri(model, 0, [-0.016, 0, 0], [0.016, 0, 0], [topSwayX, 1.18, 0]);
  pushTri(model, 0, [0, 0, -0.016], [0, 0, 0.016], [topSwayX, 1.18, 0]);
  pushTri(model, 0, [-0.016, 0.08, 0], [0.016, 0.08, 0], [0.16, 0.42, 0.05]);
  pushTri(model, 0, [-0.016, 0.08, 0], [0.016, 0.08, 0], [-0.15, 0.38, -0.06]);
  return bloomBuffer(model);
}

function bloomBuffer(model: BloomModel): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(model.positions, 3));
  const normals = model.normals ?? model.positions.map((_, k) => (k % 3 === 1 ? 1 : 0));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('part', new THREE.Float32BufferAttribute(model.part, 1));
  geometry.instanceCount = 0;
  return geometry;
}

interface BloomLayer {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly places: THREE.InstancedBufferAttribute;
  planted: number;
}

/** Smooth organic drifting wave field across the meadow. */
function driftWave(x: number, z: number): number {
  const wx = x * 0.21 + 1.35 * Math.sin(z * 0.16 + 0.7);
  const wz = z * 0.21 + 1.35 * Math.cos(x * 0.14 - 0.4);
  return Math.sin(wx) * Math.cos(wz) + 0.42 * Math.sin(x * 0.49 - z * 0.43);
}

/** Tufts and wildflowers round the scene, everywhere `clear` does not keep them out. */
export class Grass {
  public readonly object = new THREE.Group();

  private readonly first = uniform(new THREE.Color(OWN_GREENS[0]));
  private readonly second = uniform(new THREE.Color(OWN_GREENS[1]));
  private readonly blooms = [uniform(new THREE.Color(OWN_BLOOMS[0])), uniform(new THREE.Color(OWN_BLOOMS[1]))] as const;
  private blooming: Palette['flowers'] | undefined;
  private readonly snow = uniform(0);
  private readonly lush = uniform(0);
  private readonly cells = new GrassCells();
  private readonly kinds: readonly { readonly mesh: THREE.Mesh; readonly geometry: THREE.InstancedBufferGeometry; readonly tufts: THREE.InstancedBufferAttribute }[];
  private readonly flowerLayers: readonly [BloomLayer, BloomLayer];
  private amount = 0;

  public constructor() {
    this.object.name = 'grass';
    this.kinds = KINDS.map((kind, index) => {
      const geometry = tuftGeometry(kind);
      const tufts = new THREE.InstancedBufferAttribute(new Float32Array(MOST * TUFT), TUFT);
      // Not marked as dynamic: three.js sends such a buffer whole in every frame, changed or not.
      geometry.setAttribute('tuft', tufts);
      const mesh = new THREE.Mesh(geometry, this.grassMaterial(index));
      mesh.name = `grass-${index}`;
      mesh.receiveShadow = true;
      // Whole squares are left out before drawing.
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.object.add(mesh);
      return { mesh, geometry, tufts };
    });
    this.flowerLayers = [
      this.createBloomLayer('flowers-petals', petalDriftGeometry(), PETAL_MOST, 0),
      this.createBloomLayer('flowers-spikes', spikeGeometry(), SPIKE_MOST, 1)
    ];
  }

  private grassMaterial(kind: number): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
    const noise = houseNoiseTexture() as THREE.Texture;
    const tuft = attribute<'vec4'>('tuft', 'vec4');
    const blade = attribute<'float'>('blade', 'float');
    const foot = vec3(tuft.x, tuft.z, tuft.y);
    const tone = fract(sin(tuft.x.mul(12.9898).add(tuft.y.mul(78.233))).mul(43758.5));
    // Every tuft changes its kind at a distance of its own, so that no line runs over the meadow.
    const away = distance(cameraPosition, foot).add(tone.sub(0.5).mul(GRASS_BLEND * 2));
    const from = GRASS_REACHES[kind - 1];
    const last = kind === GRASS_REACHES.length - 1;
    const reach = GRASS_REACHES[kind] as number;
    const begins = from === undefined ? 1 : step(from, away);
    const ends = last ? smoothstep(reach, reach * 0.72, away) : step(away, reach);
    const lodLift = kind === 0 ? 1 : kind === 1 ? 1.12 : 1.24;
    const size = tuft.w.mul(ends).mul(begins).mul(lodLift);
    const [c, s] = [cos(tone.mul(628)), sin(tone.mul(628))];
    const wide = positionGeometry.xz.mul(2.1);
    // Gentle directional meadow flow so adjacent tufts comb together into a velvety carpet.
    const windAngle = sin(foot.x.mul(0.14).add(foot.z.mul(0.1))).mul(0.65).add(0.45);
    const comb = blade.mul(blade).mul(0.18);
    const localX = wide.x.mul(c).add(wide.y.mul(s)).add(cos(windAngle).mul(comb));
    const localZ = wide.y.mul(c).sub(wide.x.mul(s)).add(sin(windAngle).mul(comb));
    material.positionNode = vec3(localX, positionGeometry.y, localZ).mul(size).add(foot);
    // Grounded mossy root AO warming smoothly into sunlit meadow-gold tips, faithful to Drusniel's active palette.
    const broad = texture(noise, foot.xz.mul(0.011)).r;
    const broad2 = texture(noise, foot.xz.mul(0.024)).g;
    const middle = texture(noise, foot.xz.mul(0.07)).g;
    const patchMix = smoothstep(0.24, 0.78, broad.mul(0.42).add(broad2.mul(0.38)).add(middle.mul(0.20)));
    const groundTone = mix(this.first, this.second, patchMix);
    const patchShift = mix(vec3(0.88, 0.93, 0.86), vec3(1.10, 1.06, 0.92), smoothstep(0.25, 0.75, broad2));
    const rootColor = groundTone.mul(vec3(0.54, 0.60, 0.50));
    const tipColor = mix(groundTone, this.second, 0.64).mul(vec3(1.18, 1.16, 0.90)).mul(patchShift);
    const midDist = smoothstep(float(8), float(34), away);
    const farDist = smoothstep(float(28), float(62), away);
    const baseGreen = mix(rootColor, tipColor, smoothstep(0.0, 0.94, blade)).mul(mix(float(0.86), float(1.14), tone));
    const warmMidGreen = mix(baseGreen, baseGreen.mul(vec3(1.06, 1.03, 0.93)), midDist.mul(0.45));
    const green = mix(warmMidGreen, groundTone.mul(0.88), farDist.mul(0.16));
    const snowMask = smoothstep(0.34, 0.94, blade.mul(0.55).add(this.snow.mul(0.78))).mul(smoothstep(0, 0.12, this.snow));
    material.colorNode = mix(green, vec3(0.82, 0.86, 0.92), snowMask);
    // Subtle warm bounce and soft tip translucency scaled by meadow lushness so shadows remain crisp and atmospheric.
    const emissiveScale = smoothstep(0.0, 0.45, this.lush).mul(float(1).sub(snowMask.mul(0.9)));
    const warmBounce = this.first.rgb.mul(vec3(0.10, 0.11, 0.075)).mul(blade.mul(0.5).add(0.5));
    const tipTranslucency = tipColor.mul(vec3(0.036, 0.034, 0.018)).mul(smoothstep(0.52, 1.0, blade));
    material.emissiveNode = warmBounce.add(tipTranslucency).mul(emissiveScale);
    // Upward normal so shadows drape smoothly across the meadow carpet without spiky faceting.
    material.normalNode = transformNormalToView(vec3(0, 1, 0)).normalize();
    return material;
  }

  private createBloomLayer(name: string, geometry: THREE.InstancedBufferGeometry, most: number, index: 0 | 1): BloomLayer {
    const places = new THREE.InstancedBufferAttribute(new Float32Array(most * TUFT), TUFT);
    geometry.setAttribute('place', places);
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
    const place = attribute<'vec4'>('place', 'vec4');
    const part = attribute<'float'>('part', 'float');
    const foot = vec3(place.x, place.z, place.y);
    const tone = fract(sin(place.x.mul(12.9898).add(place.y.mul(78.233))).mul(43758.5));
    const tone2 = fract(sin(place.x.mul(93.9898).add(place.y.mul(67.345))).mul(24634.6));
    const [c, s] = [cos(tone.mul(628)), sin(tone.mul(628))];
    const { x, y, z } = positionGeometry;
    const fade = smoothstep(FLOWER_REACH, FLOWER_REACH * 0.62, distance(cameraPosition, foot));
    const size = place.w.mul(fade);
    if (index === 0) {
      // Tilt each single blossom at varied 3D pitch (18°..45°) around its head pivot before random yaw rotation.
      const isHead = step(0.1, part);
      const pitch = mix(float(0.314), float(0.785), tone2).mul(isHead);
      const cp = cos(pitch);
      const sp = sin(pitch);
      const hy = y.sub(PETAL_HEAD_Y);
      const ty = hy.mul(cp).sub(z.mul(sp)).add(PETAL_HEAD_Y);
      const tz = hy.mul(sp).add(z.mul(cp));
      const sway = y.mul(tone.sub(0.5)).mul(0.14);
      material.positionNode = vec3(x.mul(c).add(tz.mul(s)).add(sway), ty, tz.mul(c).sub(x.mul(s))).mul(size).add(foot);
      const nx = normalGeometry.x;
      const ny = normalGeometry.y;
      const nz = normalGeometry.z;
      const petalNormal = vec3(nx.mul(c).add(nz.mul(s)), ny, nz.mul(c).sub(nx.mul(s)));
      material.normalNode = transformNormalToView(petalNormal).normalize();
    } else {
      const sway = y.mul(tone.sub(0.5)).mul(0.24);
      material.positionNode = vec3(x.mul(c).add(z.mul(s)).add(sway), y, z.mul(c).sub(x.mul(s))).mul(size).add(foot);
      // Rotate outward radial floret normals by instance yaw so every spire has a sunlit side and shadowed side.
      const nx = normalGeometry.x;
      const ny = normalGeometry.y;
      const nz = normalGeometry.z;
      const worldNormal = vec3(nx.mul(c).add(nz.mul(s)), ny, nz.mul(c).sub(nx.mul(s)));
      material.normalNode = transformNormalToView(worldNormal).normalize();
    }
    const stemGreen = mix(this.first, this.second, 0.25).mul(0.62);
    const bloomColor = this.blooms[index];
    const petalTint = bloomColor.rgb.mul(mix(vec3(0.91, 0.88, 0.84), vec3(1.1, 1.06, 1.0), tone2));
    const warmCenter = mix(vec3(0.78, 0.62, 0.34), bloomColor.rgb.mul(1.08), 0.35);
    const innerPetal = mix(warmCenter, petalTint, 0.65);
    const petalGrad = mix(
      warmCenter,
      mix(innerPetal, petalTint, smoothstep(0.64, 0.96, part)),
      smoothstep(0.42, 0.72, part)
    );
    // Grounded palette-driven spire gradient: deeper moody base rising into sunlit upper florets.
    const tipGrad = smoothstep(0.34, 1.22, y);
    const budShade = smoothstep(0.46, 0.98, part);
    const spireLift = mix(float(0.66), float(1.22), tipGrad.mul(0.68).add(budShade.mul(0.32)));
    const spireCol = bloomColor.rgb.mul(spireLift).mul(mix(vec3(0.90, 0.88, 0.94), vec3(1.08, 1.05, 1.1), tone));
    const spikeAo = tipGrad.mul(0.42).add(0.64);
    const flowerColor = index === 0 ? petalGrad : spireCol.mul(spikeAo);
    const petalMask = smoothstep(0.05, 0.35, part);
    material.colorNode = mix(stemGreen, flowerColor, petalMask);
    const emissiveScale = smoothstep(0.0, 0.45, this.lush);
    material.emissiveNode =
      index === 0
        ? bloomColor.rgb.mul(0.052).mul(petalMask).mul(emissiveScale)
        : bloomColor.rgb.mul(0.062).mul(petalMask).mul(tipGrad.mul(0.55).add(0.45)).mul(emissiveScale);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.object.add(mesh);
    return { mesh, geometry, places, planted: 0 };
  }

  private syncFlowers(): void {
    const visibleAmount = this.snow.value > 0.05 ? 0 : this.amount;
    const share = this.blooming?.share ?? 0;
    const density = Math.min(1, visibleAmount * share * 6.5);
    this.flowerLayers.forEach((layer, index) => {
      layer.geometry.instanceCount = Math.round(layer.planted * density);
      layer.mesh.visible = layer.geometry.instanceCount > 0;
      const bloom = this.blooms[index];
      if (bloom) {
        const hex = (this.blooming?.colors[index] ?? OWN_BLOOMS[index]) as string;
        bloom.value.set(hex);
      }
    });
  }

  public setLook(amount: number, snow: number, palette: Palette | null = null): void {
    this.first.value.set(palette?.grass[0] ?? OWN_GREENS[0]);
    this.second.value.set(palette?.grass[1] ?? OWN_GREENS[1]);
    this.blooming = palette?.flowers;
    this.snow.value = snow;
    // Deep snow lies over the short blades.
    this.amount = Math.max(0, amount * (1 - Math.max(0, snow - 0.35) * 1.1));
    this.lush.value = this.amount;
    this.syncFlowers();
  }

  /** Call it before drawing: it leaves out what the camera does not see. */
  public update(camera: THREE.Camera): void {
    const counts = this.cells.collect(camera, this.amount, this.kinds.map(({ tufts }) => tufts.array as Float32Array));
    counts?.forEach((count, index) => {
      const { mesh, geometry, tufts } = this.kinds[index] as (typeof this.kinds)[number];
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      tufts.clearUpdateRanges();
      tufts.addUpdateRange(0, count * TUFT);
      tufts.needsUpdate = true;
    });
  }

  /** Fills a circle. `rim` are places that get a taller tuft first, whatever `clear` says. */
  public plant(radius: number, share: number, clear: (x: number, z: number) => boolean, rim: readonly (readonly [number, number])[] = [], land: Land = FLAT_LAND): void {
    const random = seededRandom(21);
    const wanted = Math.round(MOST * share);
    const tufts = new Float32Array(wanted * TUFT);
    let count = 0;
    const set = (x: number, z: number, size: number): void => {
      tufts.set([x, z, land.at(x, z), size], count * TUFT);
      count += 1;
    };
    const plantRadius = radius * 1.45;
    // Thinning takes tufts from the end, so the two kinds are mixed.
    const every = rim.length > 0 ? Math.max(1, Math.floor(wanted / rim.length)) : Infinity;
    let next = 0;
    for (let tries = 0; tries < wanted * 1.9 && count < wanted; tries += 1) {
      const angle = random() * Math.PI * 2;
      const dist = plantRadius * Math.pow(random(), 0.54);
      const x = Math.sin(angle) * dist;
      const z = Math.cos(angle) * dist;
      if (clear(x, z)) continue;
      const wave =
        Math.sin(0.46 * x + 0.28 * z) * Math.cos(0.42 * z - 0.21 * x) * 0.68 +
        Math.sin(1.05 * x - 0.88 * z) * 0.32;
      const heightWave = 1.0 + Math.max(-1, Math.min(1, wave)) * 0.38;
      const size = (0.29 + random() * 0.3) * heightWave * (1 - 0.15 * (dist / plantRadius) ** 4);
      set(x, z, size);
      const place = count % every === 0 && count < wanted ? rim[next] : undefined;
      if (!place) continue;
      next += 1;
      set(place[0], place[1], 0.28 + random() ** 2 * 0.38);
    }
    this.cells.fill(tufts, count);
    this.plantFlowers(tufts, count, clear, land);
    this.syncFlowers();
  }

  private plantFlowers(tufts: Float32Array, count: number, clear: (x: number, z: number) => boolean, land: Land): void {
    const [petals, spikes] = this.flowerLayers;
    petals.planted = 0;
    spikes.planted = 0;
    const random = seededRandom(73);
    for (let i = 0; i < count && (petals.planted < PETAL_MOST || spikes.planted < SPIKE_MOST); i += 1) {
      const x = tufts[i * TUFT] as number;
      const z = tufts[i * TUFT + 1] as number;
      const wave = driftWave(x, z);
      // Organic continuous scatter of lush blush-pink blossoms woven densely through the upper grass tips.
      if (petals.planted < PETAL_MOST) {
        const chance = Math.min(0.46, 0.11 + Math.max(0, wave + 0.76) * 0.26);
        if (random() < chance) {
          const px = x + (random() - 0.5) * 0.55;
          const pz = z + (random() - 0.5) * 0.55;
          if (!clear(px, pz)) {
            const size = 0.29 + random() * 0.26;
            petals.places.array.set([px, pz, land.at(px, pz), size], petals.planted * TUFT);
            petals.planted += 1;
          }
        }
      }
      // Upright shaded lavender lupine spires in natural 5–9 stem drifts of varied heights.
      if (spikes.planted < SPIKE_MOST - 9 && (wave < -0.26 || (wave > -0.02 && wave < 0.28))) {
        if (random() < 0.042) {
          const clump = 5 + Math.floor(random() * 5);
          for (let k = 0; k < clump && spikes.planted < SPIKE_MOST; k += 1) {
            const a = random() * Math.PI * 2;
            const r = 0.06 + Math.sqrt(random()) * 0.48;
            const sx = x + Math.cos(a) * r;
            const sz = z + Math.sin(a) * r;
            if (clear(sx, sz)) continue;
            const heightBoost = k === 0 ? 1.18 : 0.74 + random() * 0.42;
            const size = (0.34 + random() * 0.28) * heightBoost * 1.15;
            spikes.places.array.set([sx, sz, land.at(sx, sz), size], spikes.planted * TUFT);
            spikes.planted += 1;
          }
        }
      }
    }
    petals.places.needsUpdate = true;
    spikes.places.needsUpdate = true;
  }

  public dispose(): void {
    for (const { mesh, geometry } of this.kinds) {
      geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    for (const { mesh, geometry } of this.flowerLayers) {
      geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
