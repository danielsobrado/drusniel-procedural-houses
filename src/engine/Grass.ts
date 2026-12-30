import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, distance, dot, float, fract, max, mix, normalGeometry, normalize, positionGeometry, pow, sin, smoothstep, step, texture, transformNormalToView, uniform, vec3 } from 'three/tsl';
import { FLAT_LAND, type Land } from '../app/land';
import { seededRandom } from '../app/villageLayout';
import type { Palette } from '../config/labConfig';
import { houseNoiseTexture } from '../kernel/materials/houseNoise.js';
import { GRASS_BLEND, GRASS_REACHES, GrassCells, TUFT } from './grassCells';

const MOST = 165000;
const PETAL_MOST = 28000;
const SPIKE_MOST = 13500;
const FLOWER_REACH = 54;
const OWN_GREENS = ['#4d5433', '#968a50'] as const;
const OWN_BLOOMS = ['#d8cba6', '#75657a'] as const;
const HONEY_GOLD = new THREE.Color('#cfa03c');

interface TuftKind {
  readonly blades: number;
  /** Half a blade's width at its root, in metres before scaling: fewer blades are wider, and cover as much. */
  readonly half: number;
  /** Vertical segments along each blade (1 = single triangle, 2–3 = curved arch). */
  readonly segments: 1 | 2 | 3;
}

/** From the nearest to the farthest. */
const KINDS: readonly TuftKind[] = [
  { blades: 20, half: 0.0155, segments: 3 },
  { blades: 7, half: 0.048, segments: 2 },
  { blades: 3, half: 0.078, segments: 1 }
];

type Vec3 = readonly [number, number, number];

interface BloomModel {
  readonly positions: number[];
  readonly normals?: number[];
  /** 0 = stem/leaf, 0.5 = blossom centre, 0.65..1 = florets/petals. */
  readonly part: number[];
}

function pushTri(
  model: BloomModel,
  part: number | readonly [number, number, number],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  na?: Vec3,
  nb?: Vec3,
  nc?: Vec3
): void {
  model.positions.push(...a, ...b, ...c);
  if (model.normals) {
    model.normals.push(...(na ?? [0, 1, 0]), ...(nb ?? [0, 1, 0]), ...(nc ?? [0, 1, 0]));
  }
  if (typeof part === 'number') {
    model.part.push(part, part, part);
  } else {
    model.part.push(part[0], part[1], part[2]);
  }
}

/** One tuft: lush clusters of slender arching blades spread over an organic patch. */
function tuftGeometry({ blades, half, segments }: TuftKind): THREE.InstancedBufferGeometry {
  const random = seededRandom(5 + blades);
  const positions: number[] = [];
  const normals: number[] = [];
  const bladeT: number[] = [];
  const stops = segments === 3 ? [0, 0.34, 0.68, 1] : segments === 2 ? [0, 0.52, 1] : [0, 1];
  for (let blade = 0; blade < blades; blade += 1) {
    const turn = (blade / blades) * Math.PI * 2 + (random() - 0.5) * 0.75;
    const face = turn + (random() - 0.5) * 1.1;
    const [rx, rz] = [Math.cos(turn), Math.sin(turn)];
    const [fx, fz] = [Math.cos(face), Math.sin(face)];
    const [sx, sz] = [-fz, fx];
    const [ox, oz] = [rx * 0.7 + fx * 0.3, rz * 0.7 + fz * 0.3];
    const near = segments === 3;
    const root = (near ? 0.015 : 0.03) + Math.sqrt(random()) * (near ? 0.54 : 0.4);
    const lean = (near ? 0.25 : 0.18) + random() * (near ? 0.38 : 0.28);
    const tall = 0.52 + random() * 0.72;
    const widthScale = 0.84 + random() * 0.34;
    const archDrop = near ? 0.26 : 0.18;
    const at = (t: number, side: number): Vec3 => {
      const bend = lean * t * t;
      const archY = tall * (t - archDrop * t * t * t);
      return [rx * root + fx * bend + sx * side, archY, rz * root + fz * bend + sz * side];
    };
    const push = (p: Vec3, t: number): void => {
      positions.push(...p);
      // Soft clump-center radial normal blend for silky directional sunlight sheen without spiky faceting.
      const tilt = 0.14 + 0.24 * t;
      const nx = ox * tilt;
      const nz = oz * tilt;
      const len = Math.hypot(nx, 1, nz);
      normals.push(nx / len, 1 / len, nz / len);
      bladeT.push(t);
    };
    const taper = near ? 0.84 : 0.54;
    for (let s = 0; s < stops.length - 1; s += 1) {
      const t0 = stops[s] as number;
      const t1 = stops[s + 1] as number;
      const w0 = half * widthScale * (1 - t0 * t0 * taper);
      if (s === stops.length - 2) {
        push(at(t0, -w0), t0);
        push(at(t0, w0), t0);
        push(at(t1, 0), t1);
      } else {
        const w1 = half * widthScale * (1 - t1 * t1 * taper);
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
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('blade', new THREE.Float32BufferAttribute(bladeT, 1));
  geometry.instanceCount = 0;
  return geometry;
}

const PETAL_HEAD_Y = 0.58;

/** Delicate wild camomile / meadow daisy head (18 tris: 6-tri raised honey-gold pollen dome + 6 softly rounded petite petals). */
function petalDriftGeometry(): THREE.InstancedBufferGeometry {
  const model: BloomModel = { positions: [], normals: [], part: [] };
  const y = PETAL_HEAD_Y;
  const baseR = 0.20;
  const coreR = baseR * 0.40;
  const apex: Vec3 = [0, y + 0.035, 0];
  const up: Vec3 = [0, 1, 0];
  // Prominent warm golden-ochre raised pollen dome center (6 tris).
  for (let p = 0; p < 6; p += 1) {
    const a0 = 0.15 + (p / 6) * Math.PI * 2;
    const a1 = 0.15 + ((p + 1) / 6) * Math.PI * 2;
    const c0: Vec3 = [Math.cos(a0) * coreR, y + 0.006, Math.sin(a0) * coreR];
    const c1: Vec3 = [Math.cos(a1) * coreR, y + 0.006, Math.sin(a1) * coreR];
    const nc0 = radialNormal(c0[0], c0[2], 0, 1.35);
    const nc1 = radialNormal(c1[0], c1[2], 0, 1.35);
    pushTri(model, [0.36, 0.48, 0.48], apex, c1, c0, up, nc1, nc0);
  }
  // 6 softly rounded petite petals curving gently outward and slightly downward (12 tris).
  for (let p = 0; p < 6; p += 1) {
    const a = 0.15 + (p / 6) * Math.PI * 2;
    const r = baseR * (0.93 + ((p * 37) % 11) * 0.013);
    const yOff = y + (p % 2) * 0.002;
    const base: Vec3 = [Math.cos(a) * coreR * 0.90, yOff + 0.006, Math.sin(a) * coreR * 0.90];
    const left: Vec3 = [Math.cos(a - 0.31) * r * 0.74, yOff + 0.003, Math.sin(a - 0.31) * r * 0.74];
    const right: Vec3 = [Math.cos(a + 0.31) * r * 0.74, yOff + 0.003, Math.sin(a + 0.31) * r * 0.74];
    const tip: Vec3 = [Math.cos(a) * r, yOff - 0.018, Math.sin(a) * r];
    const nBase = radialNormal(base[0], base[2], 0, 2.4);
    const nLeft = radialNormal(left[0], left[2], 0, 1.75);
    const nRight = radialNormal(right[0], right[2], 0, 1.75);
    const nTip = radialNormal(tip[0], tip[2], 0, 1.05);
    pushTri(model, [0.56, 0.80, 0.80], base, right, left, nBase, nRight, nLeft);
    pushTri(model, [0.80, 0.80, 0.98], left, right, tip, nLeft, nRight, nTip);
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

/** Airy lupine/foxglove raceme: plump, slightly drooping rounded bell-floret buds in staggered whorls along a slender stem. */
function spikeGeometry(): THREE.InstancedBufferGeometry {
  const model: BloomModel = { positions: [], normals: [], part: [] };
  const tiers = 7;
  for (let tier = 0; tier < tiers; tier += 1) {
    const t = tier / (tiers - 1);
    const y = 0.36 + t * 0.80;
    const stemR = 0.024 * (1 - t * 0.45);
    const reach = 0.148 * (1 - t * 0.48);
    const budH = 0.108 * (1 - t * 0.24);
    const budW = 0.064 * (1 - t * 0.30);
    const shade = 0.54 + t * 0.44;
    const swayX = Math.sin(t * 1.7) * 0.032;
    const buds = tier >= 5 ? 3 : 4;
    for (let side = 0; side < buds; side += 1) {
      const a = (side / buds) * Math.PI * 2 + tier * 1.18;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      const [px, pz] = [-sa, ca];
      const by = y + ((side % 2) - 0.5) * 0.022;
      const archR = stemR + (reach - stemR) * 0.58;
      const cheekR = stemR + (reach - stemR) * 0.72;
      // Plump, gently drooping bell-cup curving outward and slightly downward like wild foxglove/lupine blossoms.
      const inner: Vec3 = [swayX + ca * stemR, by + budH * 0.38, sa * stemR];
      const arch: Vec3 = [swayX + ca * archR, by + budH * 0.64, sa * archR];
      const left: Vec3 = [swayX + ca * cheekR + px * budW, by + budH * 0.16, sa * cheekR + pz * budW];
      const right: Vec3 = [swayX + ca * cheekR - px * budW, by + budH * 0.16, sa * cheekR - pz * budW];
      const mouth: Vec3 = [swayX + ca * (reach * 1.02), by - budH * 0.12, sa * (reach * 1.02)];
      const nInner = radialNormal(inner[0], inner[2], swayX, 0.45);
      const nArch = radialNormal(arch[0], arch[2], swayX, 1.15);
      const nLeft = radialNormal(left[0], left[2], swayX, 0.32);
      const nRight = radialNormal(right[0], right[2], swayX, 0.32);
      const nMouth = radialNormal(mouth[0], mouth[2], swayX, -0.18);
      // Smooth per-vertex base-to-tip shading gradient across all 4 triangles (no flat-shaded facet seams).
      const pBase = shade * 0.62;
      const pSide = shade * 0.84;
      const pHood = shade * 0.94;
      const pLip = Math.min(1, shade * 1.05);
      pushTri(model, [pBase, pHood, pSide], inner, arch, left, nInner, nArch, nLeft);
      pushTri(model, [pBase, pSide, pHood], inner, right, arch, nInner, nRight, nArch);
      pushTri(model, [pHood, pLip, pSide], arch, mouth, left, nArch, nMouth, nLeft);
      pushTri(model, [pHood, pSide, pLip], arch, right, mouth, nArch, nRight, nMouth);
    }
  }
  // Soft plump unopened terminal bud cluster at the raceme crown (rounded, never a sharp spear tip).
  const topSwayX = Math.sin(1.7) * 0.032;
  const crownBaseY = 1.17;
  const crownMidY = 1.225;
  const crownTop: Vec3 = [topSwayX, 1.27, 0];
  const crownR = 0.036;
  for (let p = 0; p < 4; p += 1) {
    const a0 = (p / 4) * Math.PI * 2 + 0.4;
    const a1 = ((p + 1) / 4) * Math.PI * 2 + 0.4;
    const b0: Vec3 = [topSwayX + Math.cos(a0) * 0.016, crownBaseY, Math.sin(a0) * 0.016];
    const b1: Vec3 = [topSwayX + Math.cos(a1) * 0.016, crownBaseY, Math.sin(a1) * 0.016];
    const m0: Vec3 = [topSwayX + Math.cos(a0) * crownR, crownMidY, Math.sin(a0) * crownR];
    const m1: Vec3 = [topSwayX + Math.cos(a1) * crownR, crownMidY, Math.sin(a1) * crownR];
    const nb0 = radialNormal(b0[0], b0[2], topSwayX, 0.25);
    const nb1 = radialNormal(b1[0], b1[2], topSwayX, 0.25);
    const nm0 = radialNormal(m0[0], m0[2], topSwayX, 0.72);
    const nm1 = radialNormal(m1[0], m1[2], topSwayX, 0.72);
    pushTri(model, [0.76, 0.88, 0.88], b0, m0, m1, nb0, nm0, nm1);
    pushTri(model, [0.76, 0.88, 0.76], b0, m1, b1, nb0, nm1, nb1);
    pushTri(model, [0.88, 0.98, 0.88], m0, crownTop, m1, nm0, [0, 1, 0], nm1);
  }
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
  private readonly sunDirection = uniform(new THREE.Vector3(-0.4, 0.53, 0.74).normalize());
  private blooming: Palette['flowers'] | undefined;
  private readonly snow = uniform(0);
  private readonly lush = uniform(0);
  private readonly dusk = uniform(0);
  private readonly time = uniform(0);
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
    // Gentle directional meadow flow + rolling gust-front wind waves along 20° (0.94, 0.34).
    const windAngle = sin(foot.x.mul(0.14).add(foot.z.mul(0.1))).mul(0.65).add(0.45);
    const comb = blade.mul(blade).mul(0.18);
    const along = foot.x.mul(0.94).add(foot.z.mul(0.34));
    const across = foot.x.mul(-0.34).add(foot.z.mul(0.94));
    const gustWave = sin(along.mul(0.24).sub(this.time.mul(1.45)).add(sin(across.mul(0.14).sub(this.time.mul(0.5))).mul(1.15))).mul(0.5).add(0.5);
    const ripple = sin(along.mul(0.55).sub(this.time.mul(1.8)).add(tone.mul(6.283))).mul(0.5).add(0.5);
    const windBend = float(0.06).add(gustWave.mul(0.28)).add(ripple.mul(0.025)).mul(blade).mul(blade);
    const localX = wide.x.mul(c).add(wide.y.mul(s)).add(cos(windAngle).mul(comb)).add(windBend.mul(0.94));
    const localY = positionGeometry.y.sub(windBend.mul(0.20));
    const localZ = wide.y.mul(c).sub(wide.x.mul(s)).add(sin(windAngle).mul(comb)).add(windBend.mul(0.34));
    material.positionNode = vec3(localX, localY, localZ).mul(size).add(foot);
    // Grounded mossy root AO warming smoothly into sunlit meadow-gold tips, faithful to Drusniel's active palette.
    const broad = texture(noise, foot.xz.mul(0.011)).r;
    const broad2 = texture(noise, foot.xz.mul(0.024)).g;
    const middle = texture(noise, foot.xz.mul(0.07)).g;
    const patchMix = smoothstep(0.24, 0.78, broad.mul(0.42).add(broad2.mul(0.38)).add(middle.mul(0.20)));
    const groundTone = mix(this.first, this.second, patchMix);
    const patchShift = mix(vec3(0.88, 0.93, 0.86), vec3(1.10, 1.06, 0.92), smoothstep(0.25, 0.75, broad2));
    // Smoothly narrow root-to-tip contrast and per-tuft jitter starting in the near-midground to eliminate sub-pixel blade shimmering.
    const midSmooth = smoothstep(float(3.5), float(18), away);
    const farDist = smoothstep(float(28), float(62), away);
    const nearRoot = groundTone.mul(vec3(0.46, 0.52, 0.44));
    const midRoot = groundTone.mul(0.84);
    const rootColor = mix(nearRoot, midRoot, midSmooth);
    const nearTip = mix(groundTone, this.second, 0.68).mul(vec3(1.22, 1.19, 0.86)).mul(patchShift);
    const midTip = mix(groundTone, this.second, 0.55).mul(1.08).mul(mix(vec3(1.0), patchShift, 0.75));
    const tipColor = mix(nearTip, midTip, midSmooth);
    const toneJitter = mix(mix(float(0.87), float(1.13), tone), mix(float(0.96), float(1.04), tone), midSmooth);
    const baseGreen = mix(rootColor, tipColor, smoothstep(0.0, 0.92, blade)).mul(toneJitter);
    const warmMidGreen = mix(baseGreen, baseGreen.mul(vec3(1.03, 1.02, 0.96)), midSmooth.mul(0.35));
    const green = mix(warmMidGreen, groundTone.mul(0.92), farDist.mul(0.22));
    const snowMask = smoothstep(0.34, 0.94, blade.mul(0.55).add(this.snow.mul(0.78))).mul(smoothstep(0, 0.12, this.snow));
    material.colorNode = mix(green, vec3(0.82, 0.86, 0.92), snowMask);
    // Rotate soft clump-center radial normal by instance yaw and calm it toward up in the midground for a velvety carpet.
    const gnx = normalGeometry.x;
    const gny = normalGeometry.y;
    const gnz = normalGeometry.z;
    const rawNormal = vec3(gnx.mul(c).add(gnz.mul(s)), gny, gnz.mul(c).sub(gnx.mul(s)));
    const grassNormal = mix(rawNormal, vec3(0, 1, 0), midSmooth.mul(0.55)).normalize();
    material.normalNode = transformNormalToView(grassNormal).normalize();
    // Sun/view-dependent subsurface scattering (SSS) + subtle bounce so sunlit tips glow warmly while shadowed roots and dusk stay grounded.
    const dayFactor = float(1).sub(smoothstep(0.05, 0.75, this.dusk));
    const emissiveScale = smoothstep(0.0, 0.45, this.lush).mul(float(1).sub(snowMask.mul(0.9))).mul(dayFactor);
    const viewDir = normalize(cameraPosition.sub(foot));
    const backLight = pow(max(float(0), dot(viewDir, this.sunDirection.negate())), float(2.0));
    const sunFacing = smoothstep(-0.2, 0.8, dot(grassNormal, this.sunDirection));
    const bladeSq = blade.mul(blade);
    const warmBounce = this.first.rgb.mul(vec3(0.048, 0.058, 0.038)).mul(blade.mul(0.82).add(0.18));
    const sssTint = mix(tipColor, vec3(0.98, 0.86, 0.36), 0.54);
    const tipTranslucency = sssTint.mul(backLight.mul(0.68).add(sunFacing.mul(0.14)).add(0.045)).mul(bladeSq);
    const windSheen = sssTint.mul(gustWave.mul(blade).mul(0.042).mul(dayFactor)).mul(float(1).sub(snowMask)).mul(smoothstep(0.0, 0.45, this.lush));
    material.emissiveNode = warmBounce.add(tipTranslucency).mul(emissiveScale).add(windSheen);
    return material;
  }

  private createBloomLayer(name: string, geometry: THREE.InstancedBufferGeometry, most: number, index: 0 | 1): BloomLayer {
    const places = new THREE.InstancedBufferAttribute(new Float32Array(most * TUFT), TUFT);
    geometry.setAttribute('place', places);
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: index === 0 ? 0.86 : 0.88, metalness: 0 });
    const place = attribute<'vec4'>('place', 'vec4');
    const part = attribute<'float'>('part', 'float');
    const foot = vec3(place.x, place.z, place.y);
    const tone = fract(sin(place.x.mul(12.9898).add(place.y.mul(78.233))).mul(43758.5));
    const tone2 = fract(sin(place.x.mul(93.9898).add(place.y.mul(67.345))).mul(24634.6));
    const [c, s] = [cos(tone.mul(628)), sin(tone.mul(628))];
    const { x, y, z } = positionGeometry;
    const fade = smoothstep(FLOWER_REACH, FLOWER_REACH * 0.62, distance(cameraPosition, foot));
    const size = place.w.mul(fade);
    const nx = normalGeometry.x;
    const ny = normalGeometry.y;
    const nz = normalGeometry.z;
    const along = foot.x.mul(0.94).add(foot.z.mul(0.34));
    const across = foot.x.mul(-0.34).add(foot.z.mul(0.94));
    const gustWave = sin(along.mul(0.24).sub(this.time.mul(1.55)).add(sin(across.mul(0.14).sub(this.time.mul(0.52))).mul(1.15))).mul(0.5).add(0.5);
    const flutter = sin(this.time.mul(2.7).add(tone.mul(6.283))).mul(0.045);
    const stemFlex = clamp(y, float(0), float(1.15));
    const flowerWind = float(0.04).add(gustWave.mul(0.22)).add(flutter).mul(stemFlex.mul(stemFlex));
    const windX = flowerWind.mul(0.94);
    const windZ = flowerWind.mul(0.34);
    const windDip = max(float(0), flowerWind).mul(0.18);
    const computeBloomWorldNormal = () => {
      if (index === 0) {
        // Tilt each camomile blossom at varied 3D pitch (10°..39°) around its head pivot before random yaw rotation.
        const isHead = step(0.1, part);
        const pitch = mix(float(0.18), float(0.68), tone2).mul(isHead);
        const cp = cos(pitch);
        const sp = sin(pitch);
        const hy = y.sub(PETAL_HEAD_Y);
        const ty = hy.mul(cp).sub(z.mul(sp)).add(PETAL_HEAD_Y);
        const tz = hy.mul(sp).add(z.mul(cp));
        const sway = y.mul(tone.sub(0.5)).mul(0.12);
        material.positionNode = vec3(x.mul(c).add(tz.mul(s)).add(sway).add(windX), ty.sub(windDip), tz.mul(c).sub(x.mul(s)).add(windZ)).mul(size).add(foot);
        const nyp = ny.mul(cp).sub(nz.mul(sp));
        const nzp = ny.mul(sp).add(nz.mul(cp));
        return vec3(nx.mul(c).add(nzp.mul(s)), nyp, nzp.mul(c).sub(nx.mul(s))).normalize();
      }
      const sway = y.mul(tone.sub(0.5)).mul(0.24);
      material.positionNode = vec3(x.mul(c).add(z.mul(s)).add(sway).add(windX), y.sub(windDip), z.mul(c).sub(x.mul(s)).add(windZ)).mul(size).add(foot);
      // Rotate outward radial floret normals by instance yaw and blend gently upward for silky bell shading.
      const rawSpireNormal = vec3(nx.mul(c).add(nz.mul(s)), ny, nz.mul(c).sub(nx.mul(s))).normalize();
      return mix(rawSpireNormal, vec3(0, 1, 0), 0.28).normalize();
    };
    const bloomWorldNormal = computeBloomWorldNormal();
    material.normalNode = transformNormalToView(bloomWorldNormal).normalize();
    const stemGreen = mix(this.first, this.second, 0.25).mul(0.62);
    const bloomColor = this.blooms[index];
    const goldCore = vec3(HONEY_GOLD.r, HONEY_GOLD.g, HONEY_GOLD.b);
    const domeColor = mix(goldCore.mul(1.28), goldCore.mul(0.84), smoothstep(0.36, 0.49, part));
    const petalTint = bloomColor.rgb.mul(mix(vec3(0.94, 0.91, 0.87), vec3(1.16, 1.13, 1.07), tone2));
    const petalBase = mix(goldCore.mul(0.95), petalTint, 0.58);
    const petalBody = mix(petalBase, petalTint, smoothstep(0.56, 0.88, part));
    const petalGrad = mix(domeColor, petalBody, smoothstep(0.47, 0.57, part));
    // Grounded palette-driven spire gradient with clean directional sun-wrap shading (no shadow-map stippling on thin petals).
    const tipGrad = smoothstep(0.34, 1.22, y);
    const budShade = smoothstep(0.46, 0.98, part);
    const sunWrap = smoothstep(-0.4, 0.85, dot(bloomWorldNormal, this.sunDirection));
    const spireSunShade = mix(float(0.74), float(1.10), sunWrap);
    const spireLift = mix(float(0.54), float(1.24), tipGrad.mul(0.68).add(budShade.mul(0.32)));
    const spireCol = bloomColor.rgb.mul(spireLift).mul(spireSunShade).mul(mix(vec3(0.90, 0.88, 0.94), vec3(1.10, 1.07, 1.13), tone));
    const spikeAo = tipGrad.mul(0.46).add(0.58);
    const flowerColor = index === 0 ? petalGrad : spireCol.mul(spikeAo);
    const petalMask = smoothstep(0.05, 0.32, part);
    material.colorNode = mix(stemGreen, flowerColor, petalMask);
    const dayFactor = float(1).sub(smoothstep(0.05, 0.75, this.dusk));
    const sunSparkle = max(float(0), dot(bloomWorldNormal, this.sunDirection));
    const emissiveScale = smoothstep(0.0, 0.45, this.lush).mul(dayFactor);
    material.emissiveNode =
      index === 0
        ? petalGrad.mul(sunSparkle.mul(0.055).add(0.025)).mul(petalMask).mul(emissiveScale)
        : bloomColor.rgb.mul(sunSparkle.mul(0.058).add(0.022)).mul(petalMask).mul(tipGrad.mul(0.55).add(0.45)).mul(emissiveScale);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    // Disable shadow-map reception on thin double-sided bell-floret spires to avoid close-up shadow-acne stippling.
    mesh.receiveShadow = index === 0;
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

  public setSun(dir: THREE.Vector3): void {
    this.sunDirection.value.copy(dir).normalize();
  }

  public setDusk(dusk: number): void {
    this.dusk.value = Math.max(0, Math.min(1, dusk));
  }

  public updateWind(seconds: number): boolean {
    if (this.amount <= 0) return false;
    this.time.value += seconds;
    return true;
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
      // Cozy 3-head camomile meadow drifts sparkling gently across the grass tips.
      if (petals.planted < PETAL_MOST - 3) {
        const chance = Math.min(0.22, 0.055 + Math.max(0, wave + 0.76) * 0.125);
        if (random() < chance) {
          const heads = 3;
          for (let h = 0; h < heads && petals.planted < PETAL_MOST; h += 1) {
            const a = random() * Math.PI * 2;
            const r = h === 0 ? random() * 0.14 : 0.07 + Math.sqrt(random()) * 0.26;
            const px = x + Math.cos(a) * r;
            const pz = z + Math.sin(a) * r;
            if (clear(px, pz)) continue;
            const size = 0.28 + random() * 0.20;
            petals.places.array.set([px, pz, land.at(px, pz), size], petals.planted * TUFT);
            petals.planted += 1;
          }
        }
      }
      // Fuller Drusniel heather-plum spires in 6–9 stem foreground & midground drifts rising above the velvety grass.
      if (spikes.planted < SPIKE_MOST - 9 && (wave < -0.24 || (wave > -0.04 && wave < 0.30))) {
        const distSq = x * x + z * z;
        const nearBoost = distSq < 1150 ? 1.45 : 1.0;
        if (random() < 0.052 * nearBoost) {
          const clump = 6 + Math.floor(random() * 4);
          for (let k = 0; k < clump && spikes.planted < SPIKE_MOST; k += 1) {
            const a = random() * Math.PI * 2;
            const r = 0.06 + Math.sqrt(random()) * 0.48;
            const sx = x + Math.cos(a) * r;
            const sz = z + Math.sin(a) * r;
            if (clear(sx, sz)) continue;
            const heightBoost = k === 0 ? 1.18 : 0.74 + random() * 0.42;
            const size = (0.34 + random() * 0.28) * heightBoost * 1.15 * 1.12;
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
