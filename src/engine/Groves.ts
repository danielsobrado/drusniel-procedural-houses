import * as THREE from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cos,
  dot,
  float,
  max,
  mix,
  normalGeometry,
  normalize,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { seededRandom } from '../app/villageLayout';
import { LAB, type Palette } from '../config/labConfig';

const TREES = 230;
/** Metres from the middle, before the meadow grows with what stands in it: the trees keep between these. */
const NEAREST = 28, FARTHEST = 60;
/** One tree in so many blossoms. */
const BLOSSOMS = 4.5;
const plain = LAB.woodland.layers[1] as (typeof LAB.woodland.layers)[number];

/** UV sub-quadrants for the 2x2 pinnate leaf sprigs inside [0.08..1.0, 0.08..1.0]. */
const SPRIG_UVS = [
  [0.09, 0.53, 0.55, 0.99],
  [0.55, 0.99, 0.55, 0.99],
  [0.09, 0.53, 0.09, 0.53],
  [0.55, 0.99, 0.09, 0.53],
] as const;

/** Safe interior of the opaque 32x32 bark patch at UV [0..0.06, 0..0.06]. */
const BARK_UV = [0.01, 0.05, 0.01, 0.05] as const;

let cachedAtlas: THREE.Texture | null = null;

/** Paint one pointed-oval botanical leaf with soft tonal gradient and delicate midrib. */
function paintLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  shade: number,
  warmth: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(0, 0, length, 0);
  const baseL = Math.round(125 + shade * 58);
  const tipL = Math.round(160 + shade * 78);
  const r0 = Math.min(255, Math.round(baseL * (0.92 + warmth * 0.09)));
  const g0 = Math.min(255, Math.round(baseL * 1.04));
  const b0 = Math.min(255, Math.round(baseL * (0.86 - warmth * 0.06)));
  const r1 = Math.min(255, Math.round(tipL * (0.95 + warmth * 0.1)));
  const g1 = Math.min(255, Math.round(tipL * 1.06));
  const b1 = Math.min(255, Math.round(tipL * (0.86 - warmth * 0.07)));
  grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
  grad.addColorStop(0.65, `rgb(${r1},${g1},${b1})`);
  grad.addColorStop(1, `rgb(${Math.min(255, r1 + 12)},${Math.min(255, g1 + 10)},${Math.min(255, b1 + 6)})`);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(length * 0.24, -width * 0.96, length * 0.72, -width * 0.78, length, 0);
  ctx.bezierCurveTo(length * 0.72, width * 0.78, length * 0.24, width * 0.96, 0, 0);
  ctx.closePath();
  ctx.fill();

  // Subtle central midrib vein for botanical crispness.
  ctx.strokeStyle = `rgba(${Math.min(255, r1 + 26)},${Math.min(255, g1 + 24)},${Math.min(255, b1 + 14)},0.42)`;
  ctx.lineWidth = Math.max(1.1, width * 0.08);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(length * 0.08, 0);
  ctx.lineTo(length * 0.86, 0);
  ctx.stroke();

  ctx.restore();
}

/** Paint a lush overlapping pinnate leafy branchlet inside one atlas quadrant. */
function paintSprigCell(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  size: number,
  seed: number
): void {
  const random = seededRandom(seed);
  const cx = x0 + size * 0.5;
  const cy = y0 + size * 0.5;
  const pad = size * 0.04;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, y0 + 2, size - 4, size - 4);
  ctx.clip();

  // Slender woody central twig and two side shoots.
  const twigTilt = (random() - 0.5) * 0.24;
  ctx.strokeStyle = 'rgb(112,96,76)';
  ctx.lineCap = 'round';
  ctx.lineWidth = size * 0.018;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.04, y0 + size - pad * 1.4);
  ctx.quadraticCurveTo(cx + size * twigTilt * 0.4, cy, cx + size * twigTilt, y0 + pad * 2.2);
  ctx.stroke();

  // Back layer of shaded overlapping leaves for dense, hole-free foliage coverage.
  const backCount = 9;
  for (let i = 0; i < backCount; i += 1) {
    const t = (i + 0.5) / backCount;
    const angle = (i * 2.399963) + random() * 0.55;
    const dist = size * (0.04 + 0.2 * Math.sqrt(t));
    const lx = cx + Math.cos(angle) * dist * 0.72;
    const ly = cy + Math.sin(angle) * dist * 0.72;
    const len = size * (0.28 + random() * 0.11);
    const wid = len * (0.44 + random() * 0.1);
    paintLeaf(ctx, lx, ly, angle + (random() - 0.5) * 0.35, len, wid, 0.12 + random() * 0.26, random());
  }

  // Pinnate front pairs along the stem + sunlit terminal spray.
  const pairs = 5;
  for (let i = 0; i < pairs; i += 1) {
    const t = 0.16 + (i / (pairs - 1)) * 0.66;
    const stemX = cx + size * twigTilt * (t - 0.35);
    const stemY = y0 + size * (0.86 - t * 0.68);
    const taper = 1 - Math.abs(t - 0.48) * 0.42;
    for (const side of [-1, 1] as const) {
      const baseAngle = side < 0 ? Math.PI + 0.42 : -0.42;
      const angle = baseAngle + (random() - 0.5) * 0.32 - side * (t * 0.28);
      const len = size * (0.31 + random() * 0.08) * taper;
      const wid = len * (0.42 + random() * 0.09);
      const ox = stemX + side * size * 0.02;
      const oy = stemY + (random() - 0.5) * size * 0.04;
      paintLeaf(ctx, ox, oy, angle, len, wid, 0.48 + t * 0.32 + random() * 0.18, random());
    }
  }

  // Terminal & crown-filling sunlit front leaves.
  for (let i = 0; i < 4; i += 1) {
    const angle = -Math.PI * 0.5 + (i - 1.5) * 0.52 + (random() - 0.5) * 0.22;
    const ox = cx + size * twigTilt * 0.7 + (random() - 0.5) * size * 0.12;
    const oy = y0 + size * (0.3 + random() * 0.18);
    const len = size * (0.26 + random() * 0.09);
    const wid = len * (0.42 + random() * 0.08);
    paintLeaf(ctx, ox, oy, angle, len, wid, 0.68 + random() * 0.32, random());
  }

  ctx.restore();
}

/** Cached 512x512 foliage & bark atlas; falls back to a 1x1 DataTexture in headless tests. */
function foliageAtlas(): THREE.Texture {
  if (cachedAtlas) return cachedAtlas;
  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.needsUpdate = true;
    cachedAtlas = fallback;
    return cachedAtlas;
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.needsUpdate = true;
    cachedAtlas = fallback;
    return cachedAtlas;
  }

  ctx.clearRect(0, 0, size, size);

  // Solid opaque bark patch covering UV [0..0.06, 0..0.06] (bottom-left of canvas with flipY = true).
  const barkPx = 36;
  ctx.fillStyle = 'rgb(196,184,172)';
  ctx.fillRect(0, size - barkPx, barkPx, barkPx);
  const barkRand = seededRandom(19);
  for (let x = 0; x < barkPx; x += 2) {
    const v = Math.round(158 + barkRand() * 64);
    ctx.fillStyle = `rgb(${v},${Math.round(v * 0.94)},${Math.round(v * 0.88)})`;
    ctx.fillRect(x, size - barkPx, 2, barkPx);
  }

  // 2x2 pinnate leafy branchlets inside UV [0.08..1.0, 0.08..1.0] -> canvas x:[41..512], y:[0..471].
  const startX = Math.floor(size * 0.08);
  const cell = Math.floor((size - startX) / 2);
  paintSprigCell(ctx, startX, 0, cell, 101);
  paintSprigCell(ctx, startX + cell, 0, cell, 202);
  paintSprigCell(ctx, startX, cell, cell, 303);
  paintSprigCell(ctx, startX + cell, cell, cell, 404);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cachedAtlas = tex;
  return cachedAtlas;
}

/** Tapered tube segment for trunk and forked boughs, mapped to the opaque bark patch. */
function pushBarkTube(
  points: number[],
  normals: number[],
  uvs: number[],
  lights: number[],
  base: THREE.Vector3,
  tip: THREE.Vector3,
  baseRadius: number,
  tipRadius: number,
  sides: number
): void {
  const axis = tip.clone().sub(base).normalize();
  const ref = Math.abs(axis.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const right = new THREE.Vector3().crossVectors(ref, axis).normalize();
  const forward = new THREE.Vector3().crossVectors(axis, right).normalize();
  const [u0, u1, v0, v1] = BARK_UV;

  const ringPoint = (center: THREE.Vector3, r: number, angle: number, out: THREE.Vector3): THREE.Vector3 =>
    out.copy(center).addScaledVector(right, Math.cos(angle) * r).addScaledVector(forward, Math.sin(angle) * r);
  const ringNormal = (angle: number, out: THREE.Vector3): THREE.Vector3 =>
    out.set(0, 0, 0).addScaledVector(right, Math.cos(angle)).addScaledVector(forward, Math.sin(angle)).normalize();

  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3();
  const n0 = new THREE.Vector3(), n1 = new THREE.Vector3();
  const emit = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number): void => {
    points.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uvs.push(u, v);
    lights.push(-1);
  };

  for (let i = 0; i < sides; i += 1) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    ringPoint(base, baseRadius, a0, p0);
    ringPoint(base, baseRadius, a1, p1);
    ringPoint(tip, tipRadius, a0, p2);
    ringPoint(tip, tipRadius, a1, p3);
    ringNormal(a0, n0);
    ringNormal(a1, n1);
    emit(p0, n0, u0, v0);
    emit(p1, n1, u1, v0);
    emit(p2, n0, u0, v1);
    emit(p1, n1, u1, v0);
    emit(p3, n1, u1, v1);
    emit(p2, n0, u0, v1);
  }
}

/** One full, cloud-like leafy tree: tapered trunk, forked boughs, and overlapping leaf-sprig quads. */
function treeGeometry(): THREE.InstancedBufferGeometry {
  const random = seededRandom(31);
  const points: number[] = [], normals: number[] = [], uvs: number[] = [], lights: number[] = [];

  // Tapered 8-sided trunk + 4 forked main boughs reaching into the crown.
  pushBarkTube(points, normals, uvs, lights, new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0.05, 3.85, -0.04), 0.34, 0.14, 8);
  pushBarkTube(points, normals, uvs, lights, new THREE.Vector3(0.02, 2.35, 0), new THREE.Vector3(1.55, 3.25, 0.45), 0.14, 0.06, 5);
  pushBarkTube(points, normals, uvs, lights, new THREE.Vector3(-0.02, 2.55, 0.02), new THREE.Vector3(-1.45, 3.45, 0.6), 0.14, 0.06, 5);
  pushBarkTube(points, normals, uvs, lights, new THREE.Vector3(0, 2.25, -0.04), new THREE.Vector3(0.32, 3.0, -1.5), 0.13, 0.06, 5);
  pushBarkTube(points, normals, uvs, lights, new THREE.Vector3(-0.03, 2.1, 0.04), new THREE.Vector3(-0.38, 2.6, 1.45), 0.12, 0.05, 5);

  // Six overlapping crown boughs: x, y, z, radius, and sprig quad count (720 quads = 1,440 leaf tris).
  const boughs = [
    [0, 5.0, 0, 2.6, 170],
    [2.0, 3.1, 0.6, 2.0, 115],
    [-1.9, 3.4, 0.8, 2.1, 125],
    [0.4, 2.9, -2.0, 2.0, 115],
    [-0.5, 2.4, 2.0, 1.8, 100],
    [0.6, 6.7, 0.2, 1.7, 95],
  ] as const;

  const center = new THREE.Vector3();
  const out = new THREE.Vector3();
  const tangentA = new THREE.Vector3();
  const tangentB = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const quadPos = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const cornerNormal = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  const pushVertex = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, light: number): void => {
    points.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uvs.push(u, v);
    lights.push(light);
  };

  for (const [bx, by, bz, radius, count] of boughs) {
    center.set(bx, by, bz);
    for (let i = 0; i < count; i += 1) {
      // Stratified Fibonacci sphere with organic jitter so the crown has zero bald gaps.
      const frac = (i + 0.5) / count;
      const yDir = 1 - frac * 1.78 + (random() - 0.5) * 0.14;
      const clampedY = Math.max(-0.85, Math.min(0.98, yDir));
      const ring = Math.sqrt(Math.max(0, 1 - clampedY * clampedY));
      const theta = i * goldenAngle + random() * 0.65;
      out.set(Math.cos(theta) * ring, clampedY, Math.sin(theta) * ring).normalize();

      // Inner core-filling shell + lush outer canopy shell.
      const isInner = i % 3 === 0;
      const radialFrac = isInner ? 0.36 + random() * 0.34 : 0.72 + random() * 0.3;
      const quadSize = isInner ? 1.18 + random() * 0.37 : 0.92 + random() * 0.48;
      const half = quadSize * 0.5;
      quadPos.copy(center).addScaledVector(out, radius * radialFrac);

      // Build tangential quad basis with varied in-plane spin and gentle pitch/roll breakup.
      if (Math.abs(out.y) < 0.92) tangentA.crossVectors(worldUp, out).normalize();
      else tangentA.set(1, 0, 0).cross(out).normalize();
      tangentB.crossVectors(out, tangentA).normalize();

      const spin = random() * Math.PI * 2;
      const cs = Math.cos(spin), sn = Math.sin(spin);
      right.copy(tangentA).multiplyScalar(cs).addScaledVector(tangentB, sn);
      up.copy(tangentB).multiplyScalar(cs).addScaledVector(tangentA, -sn);

      // Mild tilt toward/away from outward direction so silhouettes read naturally from all angles.
      right.addScaledVector(out, (random() - 0.5) * 0.55).normalize();
      up.addScaledVector(out, (random() - 0.5) * 0.55).normalize();

      const [u0, u1, v0, v1] = SPRIG_UVS[Math.floor(random() * SPRIG_UVS.length)]!;
      const flipU = random() < 0.5;
      const lu0 = flipU ? u1 : u0;
      const lu1 = flipU ? u0 : u1;

      // Continuous radial core-to-tip and vertical crown AO (0.12 deep interior -> 1.0 sunlit top).
      const crownHeight = Math.min(1, Math.max(0, (quadPos.y - 1.4) / 6.6));
      const baseLight = Math.min(
        1,
        Math.max(0.12, 0.14 + radialFrac * 0.4 + Math.max(0, out.y * 0.5 + 0.5) * 0.24 + crownHeight * 0.24 + (random() - 0.5) * 0.08)
      );

      const offsets: readonly [number, number, number, number][] = [
        [-half, -half, lu0, v0],
        [half, -half, lu1, v0],
        [half, half, lu1, v1],
        [-half, half, lu0, v1],
      ];
      const corners = offsets.map(([ox, oy, cu, cv]) => {
        const p = corner.copy(quadPos).addScaledVector(right, ox).addScaledVector(up, oy).clone();
        // Smooth outward macro-bough spherical normal biased gently upward.
        const n = cornerNormal.copy(p).sub(center).normalize().lerp(worldUp, 0.22).normalize().clone();
        return { p, n, u: cu, v: cv };
      });

      const [c0, c1, c2, c3] = corners as [
        { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number },
        { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number },
        { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number },
        { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number },
      ];
      pushVertex(c0.p, c0.n, c0.u, c0.v, baseLight);
      pushVertex(c1.p, c1.n, c1.u, c1.v, baseLight);
      pushVertex(c2.p, c2.n, c2.u, c2.v, baseLight);
      pushVertex(c0.p, c0.n, c0.u, c0.v, baseLight);
      pushVertex(c2.p, c2.n, c2.u, c2.v, baseLight);
      pushVertex(c3.p, c3.n, c3.u, c3.v, baseLight);
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('light', new THREE.Float32BufferAttribute(lights, 1));
  return geometry;
}

/** x, z, size and a number of its own for every tree. They stand in groves with gaps to look through. */
export function groveTrees(): Float32Array {
  const random = seededRandom(77);
  const trees = new Float32Array(TREES * 4);
  for (let count = 0; count < TREES;) {
    const angle = random() * Math.PI * 2, deep = random();
    if (Math.sin(angle * 5 + 0.6) + 0.6 * Math.sin(angle * 11) < random() * 1.1 - 0.75 - deep * 0.5) continue;
    const radius = NEAREST + (FARTHEST - NEAREST) * deep;
    trees.set([Math.cos(angle) * radius, Math.sin(angle) * radius, 0.62 + random() * 0.6, random()], count * 4);
    count += 1;
  }
  return trees;
}

/** The trees round a meadow, in the colours of its palette: one draw call. */
export class Groves {
  private readonly shade = uniform(new THREE.Color(plain.shade));
  private readonly sun = uniform(new THREE.Color(plain.sun));
  private readonly bloom = uniform(new THREE.Color(plain.sun));
  private readonly sunDir = uniform(new THREE.Vector3(0.45, 0.72, 0.52).normalize());
  private readonly dusk = uniform(0);
  private readonly snow = uniform(0);
  private readonly spread = uniform(1);
  private readonly time = uniform(0);
  private readonly material = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide,
    alphaTest: 0.32,
    alphaToCoverage: true,
    roughness: 0.94,
    metalness: 0,
  });
  public readonly mesh: THREE.Mesh;

  public constructor() {
    const geometry = treeGeometry();
    geometry.setAttribute('tree', new THREE.InstancedBufferAttribute(groveTrees(), 4));
    geometry.instanceCount = TREES;

    const tree = attribute<'vec4'>('tree', 'vec4');
    const light = attribute<'float'>('light', 'float');
    const foot = tree.xy.mul(this.spread);

    // Whoever looks from beyond the trees looks through the ones on their own side.
    const eye = vec2(cameraPosition.x, cameraPosition.z);
    const away = eye.length();
    const before = smoothstep(0.1, 0.5, eye.div(away.max(0.01)).dot(tree.xy.normalize()))
      .mul(smoothstep(NEAREST - 9, NEAREST - 3, away.div(this.spread)));
    const size = tree.z.mul(float(1).sub(before));

    const [c, s] = [cos(tree.w.mul(628)), sin(tree.w.mul(628))];
    const turned = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

    // Rolling 20° wind-gust crown sway (trunk base stays rooted) + outer leaf-sprig flutter.
    const along = foot.x.mul(0.94).add(foot.y.mul(0.34));
    const gust = sin(along.mul(0.11).sub(this.time.mul(1.15)).add(tree.w.mul(3.14))).mul(0.5).add(0.5);
    const crownPin = smoothstep(float(1.2), float(7.2), positionGeometry.y);
    const crownSway = float(0.06).add(gust.mul(0.24)).mul(crownPin);
    const leafFlutter = sin(
      this.time.mul(2.9).add(positionGeometry.x.mul(1.8)).add(positionGeometry.z.mul(1.6)).add(tree.w.mul(6.283))
    )
      .mul(0.065)
      .mul(light.max(0));
    const windOffset = vec3(
      crownSway.mul(0.94).add(leafFlutter.mul(0.7)),
      leafFlutter.mul(0.22),
      crownSway.mul(0.34).add(leafFlutter.mul(0.5))
    ).mul(size);

    const worldPos = turned(positionGeometry).mul(size).add(vec3(foot.x, 0, foot.y)).add(windOffset);
    const turnedNormal = normalize(turned(normalGeometry));
    // Upward-biased soft dome normal prevents PBR shadow sides from crushing to black.
    const domeNormal = normalize(mix(turnedNormal, vec3(0, 1, 0), float(0.62)));

    this.material.positionNode = worldPos;
    this.material.normalNode = transformNormalToView(domeNormal).normalize();

    const atlasSample = texture(foliageAtlas(), uv());
    this.material.opacityNode = atlasSample.a;

    // Soft half-Lambert sun wrap combined with radial/vertical crown AO.
    const sunWrap = dot(turnedNormal, this.sunDir).mul(0.5).add(0.5).clamp(0, 1);
    const crownLight = max(light, float(0)).mul(0.56).add(sunWrap.mul(0.44)).clamp(0, 1);

    // Some trees are greener and some more golden, and one here and there blossoms.
    const green = mix(this.sun, mix(this.shade, this.sun, 0.3), smoothstep(0.3, 0.8, tree.w));
    const blossom = smoothstep(1 / BLOSSOMS, 1 / BLOSSOMS - 0.001, tree.w);
    const shadowTone = mix(this.shade.mul(0.8), this.bloom.mul(0.75), blossom);
    const midTone = mix(mix(this.shade, green, 0.56), this.bloom.mul(0.92), blossom);
    const sunlitTone = mix(green, this.bloom, blossom);

    const shadedLeaf = mix(
      mix(shadowTone, midTone, smoothstep(0.06, 0.54, crownLight)),
      sunlitTone,
      smoothstep(0.44, 0.94, crownLight)
    );
    const leafTex = atlasSample.rgb.mul(0.72).add(0.32);

    // Subtle warm backlit translucency on crown edges, damped cleanly at dusk/night.
    const viewDir = normalize(cameraPosition.sub(worldPos));
    const backScatter = pow(max(dot(viewDir, this.sunDir.negate()), float(0)), float(3));
    const dayFactor = float(1).sub(this.dusk.clamp(0, 1));
    const translucency = backScatter.mul(max(light, float(0))).mul(dayFactor).mul(0.28);
    const leafColor = shadedLeaf.mul(leafTex).add(sunlitTone.mul(vec3(1.15, 1.1, 0.78)).mul(translucency));

    const barkColor = vec3(0.16, 0.115, 0.085).mul(atlasSample.rgb.mul(0.45).add(0.65));
    const isLeaf = smoothstep(-0.5, -0.05, light);
    const white = smoothstep(0.36, 0.82, max(light, float(0)).mul(0.62).add(turnedNormal.y.mul(0.42))).mul(this.snow);
    this.material.colorNode = mix(mix(barkColor, leafColor, isLeaf), vec3(0.77, 0.84, 0.91), white);

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'groves';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  public setLook(
    enabled: boolean,
    snow: number,
    spread: number,
    palette: Palette | null,
    sun?: THREE.Vector3,
    dusk?: number
  ): void {
    this.mesh.visible = enabled;
    this.snow.value = snow;
    this.spread.value = spread;
    this.shade.value.set(palette?.woods[0] ?? plain.shade);
    this.sun.value.set(palette?.woods[1] ?? plain.sun);
    // It blossoms in the flowers at its foot, half gone over to leaf.
    this.bloom.value.set(palette?.flowers.colors[0] ?? plain.sun).lerp(this.sun.value, palette ? 0.5 : 0);
    if (sun) this.sunDir.value.copy(sun).normalize();
    if (dusk !== undefined) this.dusk.value = dusk;
  }

  public update(seconds: number): boolean {
    if (!this.mesh.visible) return false;
    this.time.value += seconds;
    return true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
