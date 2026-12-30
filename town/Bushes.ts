import * as THREE from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  clamp,
  color,
  cos,
  dot,
  float,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  uv,
  vec3,
  vec4
} from 'three/tsl';
import { seededRandom } from '../src/app/villageLayout';
import type { Palette } from '../src/config/labConfig';
import type { TownOrder, TownWeather } from '../src/engine/TownCompany';
import type { Place } from './routes';

interface Lobe {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  readonly tint: number;
  readonly shadeBias: number;
  readonly phase: number;
  readonly cards: number;
  readonly cardScale: readonly [number, number];
  readonly blooms: boolean;
  readonly vineAnchor?: {
    readonly x: number;
    readonly z: number;
    readonly groundY: number;
  };
}

interface WallCandidate {
  readonly x: number;
  readonly z: number;
  readonly wallDist: number;
  readonly cornerScore: number;
}

/** Fallback Drusniel Hearthsmoke wildflower tones (tallow cream, muted heather, warm bone, dusky plum). */
const DEFAULT_BLOSSOMS: readonly THREE.Color[] = [
  new THREE.Color('#d8cba6'),
  new THREE.Color('#e6dcc2'),
  new THREE.Color('#958296'),
  new THREE.Color('#c8ba98')
];

function blossomPaletteOf(palette: Palette | null): readonly THREE.Color[] {
  if (!palette) return DEFAULT_BLOSSOMS;
  const primary = new THREE.Color(palette.flowers.colors[0]);
  const secondary = new THREE.Color(palette.flowers.colors[1]);
  const softPrimary = primary.clone().lerp(new THREE.Color('#efe7d4'), 0.28);
  const mutedSecondary = secondary.clone().lerp(primary, 0.32);
  return [primary, softPrimary, mutedSecondary, secondary];
}

let cachedSprigTexture: THREE.CanvasTexture | null = null;
let cachedBlossomTexture: THREE.CanvasTexture | null = null;
let cachedShadowTexture: THREE.CanvasTexture | null = null;

/** Draws a soft, velvety ovate leaf with gentle internal gradient so adjacent cards blend cohesively. */
function drawPointedLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  length: number,
  width: number,
  shade: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Soft ovate leaf blade silhouette (Tiny Glade Ref 2 style)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(width * 0.64, -length * 0.25, width * 0.56, -length * 0.74, 0, -length);
  ctx.bezierCurveTo(-width * 0.56, -length * 0.74, -width * 0.64, -length * 0.25, 0, 0);
  ctx.closePath();

  // Gentle cohesive base-to-tip gradient without harsh dark-vs-light contrast inside the sprig
  const grad = ctx.createLinearGradient(0, 0, 0, -length);
  const baseVal = Math.max(162, Math.min(220, Math.round(186 + shade * 24)));
  const midVal = Math.max(192, Math.min(238, Math.round(216 + shade * 18)));
  const tipVal = Math.max(216, Math.min(252, Math.round(238 + shade * 12)));
  grad.addColorStop(0, `rgb(${Math.round(baseVal * 0.92)}, ${baseVal}, ${Math.round(baseVal * 0.93)})`);
  grad.addColorStop(0.55, `rgb(${Math.round(midVal * 0.96)}, ${midVal}, ${Math.round(midVal * 0.94)})`);
  grad.addColorStop(1, `rgb(${tipVal}, ${tipVal}, ${Math.round(tipVal * 0.95)})`);
  ctx.fillStyle = grad;
  ctx.fill();

  // Whisper-soft edge contour so overlapping leaves read subtly up close without harsh cutout outlines
  ctx.strokeStyle = `rgba(38, 66, 46, ${shade < 0 ? 0.11 : 0.07})`;
  ctx.lineWidth = Math.max(0.9, width * 0.03);
  ctx.stroke();

  // Delicate central midrib highlight
  ctx.beginPath();
  ctx.moveTo(0, -length * 0.12);
  ctx.lineTo(0, -length * 0.82);
  ctx.strokeStyle = `rgba(255, 255, 240, ${Math.max(0.08, 0.14 + shade * 0.06)})`;
  ctx.lineWidth = Math.max(1.0, width * 0.042);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

/** Procedural 256x256 leafy sprig cutout texture (12 overlapping smooth ovate leaves for a velvety cloud silhouette). */
function getSprigTexture(): THREE.CanvasTexture {
  if (cachedSprigTexture) return cachedSprigTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.52;

    // Soft back/lower ring (4 leaves)
    drawPointedLeaf(ctx, cx - 12, cy + 24, -2.35, 76, 40, -0.45);
    drawPointedLeaf(ctx, cx + 12, cy + 24, 2.32, 76, 40, -0.42);
    drawPointedLeaf(ctx, cx - 16, cy + 8, -1.72, 84, 42, -0.25);
    drawPointedLeaf(ctx, cx + 16, cy + 8, 1.68, 84, 42, -0.22);

    // Mid-layer fanning leaves (4 leaves)
    drawPointedLeaf(ctx, cx - 14, cy - 6, -1.16, 88, 44, -0.02);
    drawPointedLeaf(ctx, cx + 14, cy - 6, 1.12, 88, 44, 0.04);
    drawPointedLeaf(ctx, cx - 4, cy + 28, -3.02, 68, 38, -0.32);
    drawPointedLeaf(ctx, cx + 6, cy + 28, 2.96, 68, 38, -0.28);

    // Upper/front soft dome leaves (4 leaves)
    drawPointedLeaf(ctx, cx - 8, cy - 16, -0.56, 92, 46, 0.24);
    drawPointedLeaf(ctx, cx + 8, cy - 16, 0.54, 92, 46, 0.28);
    drawPointedLeaf(ctx, cx, cy - 24, -0.02, 94, 46, 0.42);
    drawPointedLeaf(ctx, cx - 1, cy + 8, 0.14, 70, 40, 0.18);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedSprigTexture = tex;
  return tex;
}

/** Procedural 128x128 soft cupped rose/blossom rosette texture. */
function getBlossomTexture(): THREE.CanvasTexture {
  if (cachedBlossomTexture) return cachedBlossomTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    // 5 soft rounded rose petals
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 - Math.PI * 0.5;
      const px = cx + Math.cos(a) * 20;
      const py = cy + Math.sin(a) * 20;
      const grad = ctx.createRadialGradient(px, py, 3, px, py, 27);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.75, 'rgba(244, 236, 238, 0.98)');
      grad.addColorStop(1, 'rgba(218, 204, 210, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, 27, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner cupped petals
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const px = cx + Math.cos(a) * 10;
      const py = cy + Math.sin(a) * 10;
      ctx.fillStyle = 'rgba(255, 249, 245, 0.97)';
      ctx.beginPath();
      ctx.arc(px, py, 14.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm golden-cream center
    const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, 11.5);
    core.addColorStop(0, 'rgba(255, 224, 130, 1)');
    core.addColorStop(0.7, 'rgba(246, 204, 110, 0.96)');
    core.addColorStop(1, 'rgba(246, 204, 110, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedBlossomTexture = tex;
  return tex;
}

/** Procedural 128x128 soft radial contact occlusion disc for deep crevices beneath bushes. */
function getShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTexture) return cachedShadowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.49);
    grad.addColorStop(0, 'rgba(7, 20, 13, 1.0)');
    grad.addColorStop(0.38, 'rgba(7, 20, 13, 0.85)');
    grad.addColorStop(0.7, 'rgba(9, 24, 16, 0.36)');
    grad.addColorStop(1, 'rgba(9, 24, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedShadowTexture = tex;
  return tex;
}

/** Unit billboard quad as InstancedBufferGeometry. */
function createUnitQuad(): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geom = new THREE.InstancedBufferGeometry();
  geom.setIndex(plane.getIndex());
  geom.setAttribute('position', plane.getAttribute('position'));
  geom.setAttribute('normal', plane.getAttribute('normal'));
  geom.setAttribute('uv', plane.getAttribute('uv'));
  plane.dispose();
  return geom;
}

/** Unit horizontal ground quad as InstancedBufferGeometry. */
function createGroundQuad(): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);
  const geom = new THREE.InstancedBufferGeometry();
  geom.setIndex(plane.getIndex());
  geom.setAttribute('position', plane.getAttribute('position'));
  geom.setAttribute('normal', plane.getAttribute('normal'));
  geom.setAttribute('uv', plane.getAttribute('uv'));
  plane.dispose();
  return geom;
}

/** Estimates outward wall normal from the distance field `away(x, z)`. */
function wallGradient(away: (x: number, z: number) => number, x: number, z: number): readonly [number, number, number] {
  const eps = 0.22;
  const gx = (away(x + eps, z) - away(x - eps, z)) / (2 * eps);
  const gz = (away(x, z + eps) - away(x, z - eps)) / (2 * eps);
  const len = Math.hypot(gx, gz);
  if (len < 1e-4) return [0, 0, 0];
  return [gx / len, gz / len, len];
}

/** Deterministic in-place Fisher-Yates shuffle. */
function shuffle<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
}

/** Collects organic foundation bush lobes hugging EVERY visible building (central plaza building + all houses). */
function collectFoundationLobes(
  { plan, away, land, greenery }: TownOrder,
  toStreet: (x: number, z: number) => number,
  random: () => number
): Lobe[] {
  const lobes: Lobe[] = [];
  const centers: Place[] = [];

  const placeCluster = (x: number, z: number, wallDist: number, minGap: number, preferCorner: boolean): boolean => {
    if (centers.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < minGap)) return false;

    centers.push([x, z]);
    const puffCount = 2 + Math.floor(random() * 3); // 2-4 overlapping sculpted lobes
    const baseTint = random();
    const basePhase = random();
    const hasBlooms = random() < 0.55;
    const growVines = wallDist < 0.65 && random() < 0.4;
    const [nx, nz] = wallGradient(away, x, z);
    const tx = -nz;
    const tz = nx;

    for (let p = 0; p < puffCount; p += 1) {
      let lx = x;
      let lz = z;
      if (p > 0) {
        // Fan secondary lobes mostly along the wall tangent and slightly outward so they hug the base
        const side = p % 2 === 1 ? 1 : -1;
        const along = (0.38 + random() * 0.52) * side * (p >= 3 ? 0.65 : 1);
        const out = (random() - 0.25) * 0.34;
        lx = x + tx * along + nx * out;
        lz = z + tz * along + nz * out;
        const subWall = away(lx, lz);
        if (subWall < 0.12 || (subWall > 0.75 && toStreet(lx, lz) < 2.15)) continue;
      }

      const scaleDrop = p === 0 ? (preferCorner ? 1.12 : 1.02) : 0.65 + random() * 0.32;
      const radius = Math.min(1.18, Math.max(0.48, (0.56 + random() * 0.5) * scaleDrop));
      const height = Math.min(1.65, Math.max(0.62, (0.76 + random() * 0.84) * scaleDrop));
      const groundY = land.at(lx, lz);

      lobes.push({
        x: lx,
        y: groundY + height * 0.42,
        z: lz,
        rx: radius * (0.92 + random() * 0.18),
        ry: height * 0.54,
        rz: radius * (0.92 + random() * 0.18),
        tint: Math.min(1, Math.max(0, baseTint + (random() - 0.5) * 0.22)),
        shadeBias: 1.0,
        phase: (basePhase + random() * 0.18) % 1,
        cards: Math.round(53 + radius * 47),
        cardScale: [0.19, 0.31],
        blooms: hasBlooms && (p === 0 || random() < 0.65),
        vineAnchor: p === 0 && growVines ? { x: lx, z: lz, groundY } : undefined
      });
    }
    return true;
  };

  // Helper to scan a rectangular region around a building and prioritize corners & cozy wall bases
  const collectWallCandidates = (
    cx: number,
    cz: number,
    halfExtent: number,
    step: number,
    skipPoint: (x: number, z: number) => boolean
  ): WallCandidate[] => {
    const found: WallCandidate[] = [];
    for (let ox = -halfExtent; ox <= halfExtent; ox += step) {
      for (let oz = -halfExtent; oz <= halfExtent; oz += step) {
        const x = cx + ox + (random() - 0.5) * step * 0.55;
        const z = cz + oz + (random() - 0.5) * step * 0.55;
        const wallDist = away(x, z);
        if (wallDist < 0.15 || wallDist > 0.95) continue;
        // Only avoid the center of streets; allow bushes right along walls, corners & awnings
        const streetDist = toStreet(x, z);
        if (wallDist > 0.72 ? streetDist < 2.05 : streetDist < 1.45) continue;
        if (skipPoint(x, z)) continue;

        // Detect outer building corners via positive tangential curvature of `away`
        const [nx, nz, gLen] = wallGradient(away, x, z);
        let cornerScore = 0;
        if (gLen > 0.25) {
          const tx = -nz * 0.65;
          const tz = nx * 0.65;
          cornerScore = away(x + tx, z + tz) + away(x - tx, z - tz) - 2 * wallDist;
        }
        found.push({ x, z, wallDist, cornerScore });
      }
    }
    shuffle(found, random);
    // Prioritize outer corners first (with organic randomness) so every building corner gets anchored
    found.sort((a, b) => (b.cornerScore > 0.14 ? 1 : 0) - (a.cornerScore > 0.14 ? 1 : 0));
    return found;
  };

  // 1. Central plaza building at (0, 0): scan strictly within the plaza ring so neighboring houses cannot steal clusters
  const plazaScan = Math.min(plan.plaza, 18);
  const plazaCandidates = collectWallCandidates(0, 0, plazaScan, 0.56, (x, z) => {
    if (Math.hypot(x, z) >= plan.plaza - 0.8) return true;
    // Keep the arched central doorway clear while allowing lush bushes on the flanking stone piers & corners
    return Math.abs(x) < 1.35 && Math.abs(z) > 0.5;
  });
  const plazaTarget = Math.max(10, Math.round(18 * greenery));
  let plazaPlaced = 0;

  // Guarantee lush sculpted foundation bushes at all 4 stone corners/piers of the central market hall (front-left, front-right, back-left, back-right)
  const quadrants: readonly (readonly [number, number])[] = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1]
  ];
  for (const [sx, sz] of quadrants) {
    let best: WallCandidate | null = null;
    let bestScore = -Infinity;
    for (const cand of plazaCandidates) {
      if (cand.x * sx <= 0.4 || cand.z * sz <= 0.4) continue;
      if (cand.wallDist < 0.16 || cand.wallDist > 0.82) continue;
      const score = cand.cornerScore * 2.2 + Math.hypot(cand.x, cand.z) * 0.12;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    if (best && placeCluster(best.x, best.z, best.wallDist, 1.25, true)) {
      plazaPlaced += 1;
    }
  }

  for (const cand of plazaCandidates) {
    if (plazaPlaced >= plazaTarget) break;
    if (placeCluster(cand.x, cand.z, cand.wallDist, 1.6, cand.cornerScore > 0.14)) {
      plazaPlaced += 1;
    }
  }

  // 2. Every village house (including foreground flanking cottages, smithy awnings, and side walls)
  const perHouseTarget = Math.max(3, Math.round(6.5 * greenery));
  for (const house of plan.houses) {
    const cosY = Math.cos(house.yaw);
    const sinY = Math.sin(house.yaw);
    const houseCandidates = collectWallCandidates(house.x, house.z, 8.8, 0.82, (x, z) => {
      // Leave a narrow doorway clearance centered on the house's front (+Z in local frame)
      const dx = x - house.x;
      const dz = z - house.z;
      const fwd = dx * sinY + dz * cosY;
      const lat = dx * cosY - dz * sinY;
      return Math.abs(lat) < 0.85 && fwd > 1.0 && fwd < 6.5;
    });

    let placedForHouse = 0;
    for (const cand of houseCandidates) {
      if (placedForHouse >= perHouseTarget) break;
      if (placeCluster(cand.x, cand.z, cand.wallDist, 1.55, cand.cornerScore > 0.14)) {
        placedForHouse += 1;
      }
    }
  }

  return lobes;
}

/** Collects tall billowing hedge/understory mounds ringing the treeline seamlessly so no horizon gap shows. */
function collectPerimeterHedgeLobes(
  { plan, away, land, greenery }: TownOrder,
  woods: readonly Place[],
  toStreet: (x: number, z: number) => number,
  random: () => number
): Lobe[] {
  const lobes: Lobe[] = [];
  const centers: Place[] = [];
  const targetClusters = Math.round(160 * greenery);

  const addHedgeCluster = (x: number, z: number, tallUnderstory: boolean): boolean => {
    if (away(x, z) < 1.35 || toStreet(x, z) < 2.6) return false;
    if (Math.hypot(x, z) < plan.plaza + 2) return false;
    const minGap = tallUnderstory ? 2.1 + random() * 1.1 : 2.3;
    if (centers.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < minGap)) return false;

    centers.push([x, z]);
    const puffCount = tallUnderstory ? 2 + Math.floor(random() * 4) : 2 + Math.floor(random() * 3);
    const baseTint = random();
    const basePhase = random();
    // Darker, cooler shaded forest-emerald tone for hedges tucked under the treeline (0.60..0.78)
    const clusterShade = tallUnderstory ? 0.6 + random() * 0.16 : 0.68 + random() * 0.12;
    // Irregular cluster archetype: low sprawling bramble, medium mound, or tall billowing thicket
    const sizeRoll = random();
    const sizeMult = sizeRoll < 0.32 ? 0.66 + random() * 0.24 : sizeRoll < 0.72 ? 0.94 + random() * 0.28 : 1.24 + random() * 0.34;

    for (let p = 0; p < puffCount; p += 1) {
      const ang = random() * Math.PI * 2;
      const offset = p === 0 ? 0 : (tallUnderstory ? (0.85 + random() * 1.55) * sizeMult : 0.55 + random() * 0.75);
      const lx = x + Math.cos(ang) * offset;
      const lz = z + Math.sin(ang) * offset;
      if (p > 0 && (away(lx, lz) < 1.0 || toStreet(lx, lz) < 2.35)) continue;
      const scaleDrop = p === 0 ? 1 : 0.58 + random() * 0.38;
      const radius = tallUnderstory
        ? Math.min(4.2, Math.max(1.25, (1.65 + random() * 1.45) * sizeMult * scaleDrop))
        : (0.82 + random() * 0.78) * scaleDrop;
      const height = tallUnderstory
        ? Math.min(5.2, Math.max(1.25, (1.85 + random() * 1.85) * sizeMult * scaleDrop))
        : (0.95 + random() * 1.1) * scaleDrop;
      const groundY = land.at(lx, lz);
      lobes.push({
        x: lx,
        y: groundY + height * 0.41,
        z: lz,
        rx: radius * (0.86 + random() * 0.28),
        ry: height * 0.54,
        rz: radius * (0.86 + random() * 0.28),
        tint: Math.min(1, Math.max(0, baseTint + (random() - 0.5) * 0.26)),
        shadeBias: Math.min(0.8, Math.max(0.58, clusterShade + (random() - 0.5) * 0.08)),
        phase: (basePhase + random() * 0.2) % 1,
        cards: tallUnderstory ? Math.round(44 + radius * 18) : Math.round(48 + radius * 26),
        cardScale: tallUnderstory ? [0.42, 0.68] : [0.27, 0.42],
        blooms: false
      });
    }
    return true;
  };

  // 1. Irregular organic understory hedgerow along the inner treeline (broken into natural thickets, never a uniform row)
  const ringTarget = Math.round(targetClusters * 0.54);
  for (let i = 0; i < ringTarget && centers.length < ringTarget; i += 1) {
    const baseAngle = ((i + random()) / Math.max(1, ringTarget)) * Math.PI * 2;
    for (let retry = 0; retry < 10; retry += 1) {
      const ang = baseAngle + (random() - 0.5) * (retry < 5 ? 0.16 : 0.28);
      const far = plan.radius * 0.88 + random() * (plan.radius * 0.24 + 7.5);
      if (addHedgeCluster(Math.sin(ang) * far, Math.cos(ang) * far, true)) break;
    }
  }

  // 2. Tall billowing understory mounds tucked directly around perimeter tree trunks for layered depth
  const nearTreeBudget = Math.round(targetClusters * 0.88);
  for (let i = 0; i < woods.length && centers.length < nearTreeBudget; i += 1) {
    const spot = woods[i];
    if (!spot) continue;
    const [tx, tz] = spot;
    if (Math.hypot(tx, tz) > plan.radius + 32) continue;
    if (random() > 0.78) continue;
    const ang = random() * Math.PI * 2;
    const off = 0.75 + random() * 1.65;
    addHedgeCluster(tx + Math.cos(ang) * off, tz + Math.sin(ang) * off, true);
  }

  // 3. Meadow-edge hedgerow clumps framing the outer cottages and filling any remaining treeline pockets
  for (let attempt = 0; centers.length < targetClusters && attempt < targetClusters * 25; attempt += 1) {
    const ang = random() * Math.PI * 2;
    const far = plan.radius * 0.84 + random() * 24;
    addHedgeCluster(Math.sin(ang) * far, Math.cos(ang) * far, far >= plan.radius * 0.9 || random() < 0.75);
  }

  return lobes;
}

/**
 * Tiny-Glade-style GPU-instanced bushes, climbing vines & hedges:
 * - Camera-facing billboard leafy sprig cards (no edge-on thin planes)
 * - Macro canopy ("fluffy") volume normals for cohesive sunlit/shaded puffs
 * - Cool blue-green interior shadows, warm golden-green sunlit tips & backlit translucency
 * - Deep dark contact occlusion discs tucked underneath each bush lobe
 * - Rose / flower buds nestled into the sunlit shell of flowering foundation bushes
 * - Lightweight climbing vines creeping up lower masonry and timber from wall-hugging bushes
 */
export class Bushes {
  public readonly object = new THREE.Group();

  private readonly sunDirection = uniform(new THREE.Vector3(0.45, 0.72, 0.52).normalize());
  private readonly snow = uniform(0);
  private readonly time = uniform(0);
  private readonly shadeCol = uniform(new THREE.Color('#35453a'));
  private readonly midCol = uniform(new THREE.Color('#4d5433'));
  private readonly sunCol = uniform(new THREE.Color('#968a50'));
  private readonly warmCrownCol = uniform(new THREE.Color('#8f6d3f'));
  private readonly airCol = uniform(new THREE.Color('#e6c79a'));
  private activePalette: Palette | null = null;

  private leafMesh: THREE.Mesh | null = null;
  private vineMesh: THREE.Mesh | null = null;
  private blossomMesh: THREE.Mesh | null = null;
  private shadowMesh: THREE.Mesh | null = null;

  public constructor() {
    this.object.name = 'bushes';
  }

  public setPalette(palette: Palette | null): void {
    this.activePalette = palette;
    this.shadeCol.value.set(palette?.woods[0] ?? '#35453a');
    this.midCol.value.set(palette?.grass[0] ?? '#4d5433');
    this.sunCol.value.set(palette?.grass[1] ?? '#968a50');
    this.warmCrownCol.value.set(palette?.woods[1] ?? '#8f6d3f');
    this.airCol.value.set(palette?.air ?? '#e6c79a');
  }

  public settle(order: TownOrder, woods: readonly Place[], toStreet: (x: number, z: number) => number): void {
    this.clear();
    if (order.greenery <= 0) return;

    const random = seededRandom(order.seed * 41 + 19);
    const foundation = collectFoundationLobes(order, toStreet, random);
    const hedges = collectPerimeterHedgeLobes(order, woods, toStreet, random);
    const lobes = [...foundation, ...hedges];
    if (lobes.length === 0) return;

    const totalCards = lobes.reduce((sum, lobe) => sum + lobe.cards, 0);
    const leafCenters = new Float32Array(totalCards * 4);
    const leafNormals = new Float32Array(totalCards * 4);
    const leafTones = new Float32Array(totalCards * 4);
    const leafShades = new Float32Array(totalCards);

    const vineCenters: number[] = [];
    const vineNormals: number[] = [];
    const vineTones: number[] = [];
    const vineShades: number[] = [];

    const shadowData = new Float32Array(lobes.length * 4);
    const blossomCenters: number[] = [];
    const blossomNormals: number[] = [];
    const blossomColors: number[] = [];
    const blossomMeta: number[] = [];

    let cardIndex = 0;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const blossomPalette = blossomPaletteOf(this.activePalette);

    const growVineStem = (
      startX: number,
      startZ: number,
      groundY: number,
      startHeight: number,
      maxHeight: number,
      tint: number,
      phase: number,
      withRoses: boolean
    ): void => {
      let vx = startX;
      let vz = startZ;
      const freq = 1.6 + random() * 1.4;
      const amp = 0.08 + random() * 0.09;
      const drift = (random() - 0.5) * 0.14;
      const wavePhase = random() * Math.PI * 2;
      const roseColor = blossomPalette[random() < 0.72 ? 0 : 1] as THREE.Color;
      const stepY = 0.17;

      for (let h = startHeight; h <= maxHeight; h += stepY) {
        const [nx, nz, gLen] = wallGradient(order.away, vx, vz);
        if (gLen < 0.2) break;

        // Project tightly onto ~11cm off the wall surface so vines hug masonry & timber
        const wallDist = order.away(vx, vz);
        if (wallDist > 0.85) break;
        const targetDist = 0.11;
        vx -= nx * (wallDist - targetDist);
        vz -= nz * (wallDist - targetDist);

        // Organic tangential meander along the wall face
        const tx = -nz;
        const tz = nx;
        const t = (h - startHeight) / Math.max(0.4, maxHeight - startHeight);
        const lateral = Math.sin(h * freq + wavePhase) * amp + drift * stepY;
        vx += tx * lateral;
        vz += tz * lateral;

        // Re-snap after tangential step so corners stay snug
        const snappedDist = order.away(vx, vz);
        if (snappedDist < 0.02 || snappedDist > 0.6) break;
        vx -= nx * (snappedDist - targetDist);
        vz -= nz * (snappedDist - targetDist);

        const py = groundY + h;
        const nLen = Math.hypot(nx * 0.85, 0.45, nz * 0.85) || 1;
        const vnx = (nx * 0.85) / nLen;
        const vny = 0.45 / nLen;
        const vnz = (nz * 0.85) / nLen;

        // Taper leaf clusters gently toward the climbing tip
        const tipTaper = 1 - t * 0.35;
        const cardsHere = t > 0.82 ? 1 : random() < 0.55 ? 2 : 1;
        for (let c = 0; c < cardsHere; c += 1) {
          const jitterT = (random() - 0.5) * 0.12;
          const jitterY = (random() - 0.5) * 0.08;
          const cx = vx + tx * jitterT + nx * (0.02 + random() * 0.04);
          const cy = py + jitterY;
          const cz = vz + tz * jitterT + nz * (0.02 + random() * 0.04);
          const scale = (0.12 + random() * 0.08) * tipTaper;
          const roll = random() * Math.PI * 2;
          const heightAO = Math.min(0.96, 0.45 + t * 0.5);
          const radialDepth = Math.min(0.96, 0.48 + t * 0.48);

          vineCenters.push(cx, cy, cz, scale);
          vineNormals.push(vnx, vny, vnz, roll);
          vineTones.push(heightAO, Math.min(1, Math.max(0, tint + (random() - 0.5) * 0.16)), (phase + random() * 0.2) % 1, radialDepth);
          vineShades.push(0.95);
        }

        // Occasional climbing pink rose bud tucked into the vine
        if (withRoses && t > 0.22 && t < 0.9 && random() < 0.22) {
          const bx = vx + nx * 0.07 + tx * (random() - 0.5) * 0.09;
          const by = py + (random() - 0.5) * 0.06;
          const bz = vz + nz * 0.07 + tz * (random() - 0.5) * 0.09;
          const budScale = 0.075 + random() * 0.042;
          const bright = 0.94 + random() * 0.14;
          const vineBudAO = Math.min(0.95, 0.42 + t * 0.52);
          blossomCenters.push(bx, by, bz, budScale);
          blossomNormals.push(vnx, vny, vnz, random() * Math.PI * 2);
          blossomColors.push(roseColor.r * bright, roseColor.g * bright, roseColor.b * bright);
          blossomMeta.push((phase + random() * 0.2) % 1, vineBudAO);
        }
      }
    };

    for (let li = 0; li < lobes.length; li += 1) {
      const lobe = lobes[li] as Lobe;
      const groundY = order.land.at(lobe.x, lobe.z);

      // Crisp dark ground contact occlusion disc tucked tightly beneath each lobe
      const shadowScale = Math.max(lobe.rx, lobe.rz) * 2.35;
      shadowData.set([lobe.x, groundY + 0.022, lobe.z, shadowScale], li * 4);

      for (let i = 0; i < lobe.cards; i += 1) {
        // Stratified spherical direction over the bush dome (slightly below equator up to zenith)
        const u = (i + 0.5) / Math.max(1, lobe.cards);
        const nyRaw = -0.26 + u * 1.24 + (random() - 0.5) * 0.14;
        const ny = Math.max(-0.32, Math.min(0.99, nyRaw));
        const ring = Math.sqrt(Math.max(0, 1 - ny * ny));
        const theta = i * goldenAngle + lobe.phase * 6.283 + (random() - 0.5) * 0.42;
        const nx = Math.cos(theta) * ring;
        const nz = Math.sin(theta) * ring;

        // Smooth continuous radial distribution (0.42 inner core -> 1.0 outer surface) with zero abrupt core/shell jump
        const rFrac = 0.42 + 0.58 * Math.pow(random(), 0.52);
        const px = lobe.x + nx * lobe.rx * rFrac;
        const py = Math.max(groundY + 0.06, lobe.y + ny * lobe.ry * rFrac);
        const pz = lobe.z + nz * lobe.rz * rFrac;

        // Smooth outward bent spherical normal from lobe center
        const nLen = Math.hypot(nx, ny + 0.08, nz) || 1;
        const lnx = nx / nLen;
        const lny = (ny + 0.08) / nLen;
        const lnz = nz / nLen;

        const [minS, maxS] = lobe.cardScale;
        const scale = (minS + random() * (maxS - minS)) * (0.94 + random() * 0.18);
        const roll = random() * Math.PI * 2;

        // Smooth continuous radial core-to-tip AO & vertical AO
        const verticalAO = Math.max(0, Math.min(1, (ny + 0.34) / 1.34));
        const radialDepth = Math.max(0, Math.min(1, (rFrac - 0.38) / 0.62));
        const heightAO = Math.max(0.08, Math.min(1, verticalAO * 0.62 + radialDepth * 0.38));
        const tint = Math.max(0, Math.min(1, lobe.tint + (random() - 0.5) * 0.14));

        leafCenters.set([px, py, pz, scale], cardIndex * 4);
        leafNormals.set([lnx, lny, lnz, roll], cardIndex * 4);
        leafTones.set([heightAO, tint, (lobe.phase + random() * 0.25) % 1, radialDepth], cardIndex * 4);
        leafShades[cardIndex] = lobe.shadeBias;
        cardIndex += 1;
      }

      // Delicate clustered blush-pink & cream rosebuds nestled among outer sunlit leaves
      if (lobe.blooms) {
        const bouquetCount = 3 + Math.floor(random() * 3);
        const paletteColor = blossomPalette[Math.floor(random() * blossomPalette.length)] as THREE.Color;
        const accentColor = blossomPalette[Math.floor(random() * blossomPalette.length)] as THREE.Color;

        for (let b = 0; b < bouquetCount; b += 1) {
          const bNy = 0.18 + random() * 0.72;
          const bTheta = random() * Math.PI * 2;
          const budsInBouquet = 3 + Math.floor(random() * 3);

          for (let k = 0; k < budsInBouquet; k += 1) {
            const ny = Math.min(0.98, Math.max(0.08, bNy + (random() - 0.5) * 0.14));
            const ring = Math.sqrt(Math.max(0, 1 - ny * ny));
            const theta = bTheta + (random() - 0.5) * 0.28;
            const nx = Math.cos(theta) * ring;
            const nz = Math.sin(theta) * ring;
            const rFrac = 0.95 + random() * 0.08;

            const px = lobe.x + nx * lobe.rx * rFrac;
            const py = Math.max(groundY + 0.16, lobe.y + ny * lobe.ry * rFrac);
            const pz = lobe.z + nz * lobe.rz * rFrac;

            const nLen = Math.hypot(nx, ny + 0.06, nz) || 1;
            const budScale = 0.082 + random() * 0.052;
            const chosen = random() < 0.72 ? paletteColor : accentColor;
            const brightness = 0.94 + random() * 0.14;
            const budHeightAO = Math.max(0.2, Math.min(1, (ny + 0.28) / 1.28));

            blossomCenters.push(px, py, pz, budScale);
            blossomNormals.push(nx / nLen, (ny + 0.06) / nLen, nz / nLen, random() * Math.PI * 2);
            blossomColors.push(chosen.r * brightness, chosen.g * brightness, chosen.b * brightness);
            blossomMeta.push((lobe.phase + random() * 0.2) % 1, budHeightAO);
          }
        }
      }

      // Climbing vines anchored to the lower masonry and timber from wall-hugging foundation bushes
      if (lobe.vineAnchor) {
        const stemCount = random() < 0.55 ? 2 : 1;
        const [nx, nz] = wallGradient(order.away, lobe.vineAnchor.x, lobe.vineAnchor.z);
        const tx = -nz;
        const tz = nx;
        for (let s = 0; s < stemCount; s += 1) {
          const offset = stemCount === 1 ? 0 : (s === 0 ? -1 : 1) * (0.22 + random() * 0.26);
          const maxH = 1.9 + random() * 1.2; // 1.9m .. 3.1m up the lower masonry & timber
          growVineStem(
            lobe.vineAnchor.x + tx * offset,
            lobe.vineAnchor.z + tz * offset,
            lobe.vineAnchor.groundY,
            0.3,
            maxH,
            lobe.tint,
            (lobe.phase + s * 0.31) % 1,
            lobe.blooms || random() < 0.35
          );
        }
      }
    }

    // 1. Contact occlusion shadow discs under each lobe
    const shadowGeom = createGroundQuad();
    shadowGeom.setAttribute('aShadow', new THREE.InstancedBufferAttribute(shadowData, 4));
    shadowGeom.instanceCount = lobes.length;
    this.shadowMesh = new THREE.Mesh(shadowGeom, this.createShadowMaterial());
    this.shadowMesh.name = 'bush-contact-shadows';
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = 1;
    this.object.add(this.shadowMesh);

    // 2. Billboard macro-volume leaf cards (receiveShadow=false prevents binary shadow-map steps across overlapping cards)
    const leafGeom = createUnitQuad();
    leafGeom.setAttribute('aCenter', new THREE.InstancedBufferAttribute(leafCenters, 4));
    leafGeom.setAttribute('aNormal', new THREE.InstancedBufferAttribute(leafNormals, 4));
    leafGeom.setAttribute('aTone', new THREE.InstancedBufferAttribute(leafTones, 4));
    leafGeom.setAttribute('aShade', new THREE.InstancedBufferAttribute(leafShades, 1));
    leafGeom.instanceCount = cardIndex;
    this.leafMesh = new THREE.Mesh(leafGeom, this.createLeafMaterial());
    this.leafMesh.name = 'bush-leaves';
    this.leafMesh.castShadow = false;
    this.leafMesh.receiveShadow = false;
    this.leafMesh.frustumCulled = false;
    this.object.add(this.leafMesh);

    // 3. Climbing vines creeping up lower masonry and timber
    const vineCount = vineCenters.length / 4;
    if (vineCount > 0) {
      const vineGeom = createUnitQuad();
      vineGeom.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(vineCenters), 4));
      vineGeom.setAttribute('aNormal', new THREE.InstancedBufferAttribute(new Float32Array(vineNormals), 4));
      vineGeom.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(vineTones), 4));
      vineGeom.setAttribute('aShade', new THREE.InstancedBufferAttribute(new Float32Array(vineShades), 1));
      vineGeom.instanceCount = vineCount;
      this.vineMesh = new THREE.Mesh(vineGeom, this.createLeafMaterial());
      this.vineMesh.name = 'bush-vines';
      this.vineMesh.castShadow = false;
      this.vineMesh.receiveShadow = false;
      this.vineMesh.frustumCulled = false;
      this.object.add(this.vineMesh);
    }

    // 4. Rose / flower buds on flowering bushes and climbing vines
    const blossomCount = blossomMeta.length / 2;
    if (blossomCount > 0) {
      const blossomGeom = createUnitQuad();
      blossomGeom.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(blossomCenters), 4));
      blossomGeom.setAttribute('aNormal', new THREE.InstancedBufferAttribute(new Float32Array(blossomNormals), 4));
      blossomGeom.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(blossomColors), 3));
      blossomGeom.setAttribute('aMeta', new THREE.InstancedBufferAttribute(new Float32Array(blossomMeta), 2));
      blossomGeom.instanceCount = blossomCount;
      this.blossomMesh = new THREE.Mesh(blossomGeom, this.createBlossomMaterial());
      this.blossomMesh.name = 'bush-blossoms';
      this.blossomMesh.receiveShadow = false;
      this.blossomMesh.frustumCulled = false;
      this.object.add(this.blossomMesh);
    }
  }

  public setWeather({ snow, sun }: TownWeather): void {
    this.snow.value = snow;
    this.sunDirection.value.copy(sun).normalize();
  }

  public update(seconds: number): void {
    this.time.value += seconds;
  }

  public clear(): void {
    for (const mesh of [this.leafMesh, this.vineMesh, this.blossomMesh, this.shadowMesh]) {
      if (!mesh) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) m.dispose();
      } else {
        mesh.material.dispose();
      }
    }
    this.leafMesh = null;
    this.vineMesh = null;
    this.blossomMesh = null;
    this.shadowMesh = null;
  }

  private createLeafMaterial(): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      alphaTest: 0.36,
      roughness: 0.96,
      metalness: 0
    });

    const aCenter = attribute<'vec4'>('aCenter', 'vec4');
    const aNormal = attribute<'vec4'>('aNormal', 'vec4');
    const aTone = attribute<'vec4'>('aTone', 'vec4');
    const shadeBias = attribute<'float'>('aShade', 'float');

    const heightAO = aTone.x;
    const tint = aTone.y;
    const phase = aTone.z;
    const radialDepth = aTone.w;

    // Camera-facing billboard expansion around world-space pivot aCenter.xyz
    const roll = aNormal.w;
    const c = cos(roll);
    const s = sin(roll);
    const rx = positionGeometry.x.mul(c).sub(positionGeometry.y.mul(s));
    const ry = positionGeometry.x.mul(s).add(positionGeometry.y.mul(c));
    const sway = sin(this.time.mul(1.7).add(phase.mul(6.28318)).add(aCenter.x.mul(0.45)))
      .mul(0.028)
      .mul(heightAO)
      .mul(radialDepth);
    const billboardOffset = cameraWorldMatrix.mul(vec4(rx, ry, 0, 0)).xyz.mul(aCenter.w);
    material.positionNode = aCenter.xyz.add(vec3(sway, 0, sway.mul(0.55))).add(billboardOffset);

    // Smooth bent spherical lobe normal so every bush shades as one continuous velvety volume with full IBL fill
    const lobeNormal = normalize(aNormal.xyz);
    material.normalNode = transformNormalToView(lobeNormal).normalize();

    const sprig = texture(getSprigTexture(), uv());
    material.opacityNode = sprig.a;

    // Smooth half-Lambert wrapped sun term + continuous radial core-to-tip AO, driven by Drusniel's active palette
    const wrapSun = pow(clamp(dot(lobeNormal, this.sunDirection).mul(0.5).add(0.5), float(0), float(1)), float(1.12));
    const upperCrown = smoothstep(0.05, 0.9, lobeNormal.y);
    const coreDepth = clamp(radialDepth.mul(0.65).add(heightAO.mul(0.35)), float(0), float(1));
    const volumeAO = mix(float(0.52), float(1.0), coreDepth);

    const coreShadowCol = this.shadeCol.rgb.mul(mix(vec3(0.62, 0.68, 0.66), vec3(0.74, 0.78, 0.72), tint));
    const shadowCol = mix(this.shadeCol.rgb, this.midCol.rgb, float(0.34).add(tint.mul(0.14))).mul(0.95);
    const midCol = mix(this.midCol.rgb, this.sunCol.rgb, float(0.24).add(tint.mul(0.18))).mul(1.06);
    const sunlitTopCol = mix(this.sunCol.rgb, this.warmCrownCol.rgb, float(0.18).add(tint.mul(0.22))).mul(1.14);

    const litWeight = clamp(wrapSun.mul(0.76).add(coreDepth.mul(0.28)).sub(0.04), float(0), float(1));
    const shadeToMid = mix(shadowCol, midCol, smoothstep(0.16, 0.6, litWeight));
    const surfaceCol = mix(
      shadeToMid,
      sunlitTopCol,
      smoothstep(0.46, 0.94, litWeight).mul(mix(float(0.42), float(1.0), upperCrown.mul(radialDepth)))
    );

    const sunShade = mix(float(0.62), float(1.1), wrapSun);
    const sculptedCol = mix(coreShadowCol, surfaceCol, smoothstep(0.08, 0.72, coreDepth)).mul(volumeAO).mul(sunShade);

    // Subtle cohesive leaf texture without harsh card-to-card contrast jumps
    const leafDetail = mix(vec3(0.86, 0.9, 0.87), vec3(1.06, 1.06, 1.02), sprig.rgb);
    const baseLeafCol = sculptedCol.mul(leafDetail);

    // Perimeter treeline hedges sit deeper and cooler in shaded woodland tones
    const coolUnderstory = smoothstep(float(1.0), float(0.6), shadeBias);
    const shadedLeafCol = mix(baseLeafCol, baseLeafCol.mul(vec3(0.78, 0.86, 0.84)), coolUnderstory.mul(0.6)).mul(shadeBias);

    // Optional snow dusting on upward-facing bush tops
    const snowMask = smoothstep(0.32, 0.86, lobeNormal.y).mul(this.snow);
    const weatheredCol = mix(shadedLeafCol, color('#e6edf5'), snowMask);

    // Subtle hearthsmoke/palette atmospheric distance haze so distant treeline hedges recede softly
    const camDist = cameraPosition.sub(aCenter.xyz).length();
    const hazeFactor = smoothstep(float(24), float(68), camDist).mul(0.28);
    material.colorNode = mix(weatheredCol, this.airCol, hazeFactor);

    // Warm backlit subsurface wrap + soft mossy shadow bounce derived from the active Drusniel palette
    const viewDir = normalize(cameraPosition.sub(aCenter.xyz));
    const backlit = pow(max(dot(viewDir.negate(), this.sunDirection), float(0)), float(2.4));
    const outerSunlit = smoothstep(0.32, 0.95, radialDepth).mul(smoothstep(0.3, 0.9, wrapSun));
    const shadowBounce = this.shadeCol.rgb.mul(float(0.14).mul(mix(float(1.0), float(0.3), wrapSun)).mul(shadeBias));
    const sunlitWrap = sunlitTopCol.mul(float(0.11).mul(outerSunlit.mul(mix(float(0.5), float(1.0), backlit))).mul(shadeBias));
    const notSnow = this.snow.mul(0.8).oneMinus();
    const airLift = this.airCol.mul(hazeFactor.mul(0.22));
    material.emissiveNode = shadowBounce.add(sunlitWrap).mul(notSnow).add(airLift);

    return material;
  }

  private createBlossomMaterial(): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      alphaTest: 0.36,
      roughness: 0.96,
      metalness: 0
    });

    const aCenter = attribute<'vec4'>('aCenter', 'vec4');
    const aNormal = attribute<'vec4'>('aNormal', 'vec4');
    const aColor = attribute<'vec3'>('aColor', 'vec3');
    const aMeta = attribute<'vec2'>('aMeta', 'vec2');

    const phase = aMeta.x;
    const heightAO = aMeta.y;

    const roll = aNormal.w;
    const c = cos(roll);
    const s = sin(roll);
    const rx = positionGeometry.x.mul(c).sub(positionGeometry.y.mul(s));
    const ry = positionGeometry.x.mul(s).add(positionGeometry.y.mul(c));
    const sway = sin(this.time.mul(1.7).add(phase.mul(6.28318)).add(aCenter.x.mul(0.45))).mul(0.024).mul(heightAO);
    const snowShrink = smoothstep(0.45, 0.08, this.snow);
    const billboardOffset = cameraWorldMatrix.mul(vec4(rx, ry, 0, 0)).xyz.mul(aCenter.w).mul(snowShrink);
    material.positionNode = aCenter.xyz.add(vec3(sway, 0, sway.mul(0.55))).add(billboardOffset);

    const lobeNormal = normalize(aNormal.xyz);
    material.normalNode = transformNormalToView(lobeNormal).normalize();

    // Smooth half-Lambert spherical shading matching parent bush lobe
    const wrapSun = pow(clamp(dot(lobeNormal, this.sunDirection).mul(0.5).add(0.5), float(0), float(1)), float(1.12));
    const sunShade = mix(float(0.64), float(1.08), wrapSun);
    const ao = mix(float(0.58), float(1.0), heightAO);
    const shadeTint = mix(vec3(0.84, 0.86, 0.88), vec3(1.0, 0.99, 0.96), wrapSun);

    const bloom = texture(getBlossomTexture(), uv());
    material.opacityNode = bloom.a;
    const camDist = cameraPosition.sub(aCenter.xyz).length();
    const hazeFactor = smoothstep(float(24), float(68), camDist).mul(0.28);
    const litBloom = bloom.rgb.mul(aColor).mul(shadeTint).mul(sunShade).mul(ao);
    material.colorNode = mix(litBloom, this.airCol, hazeFactor);
    material.emissiveNode = aColor.mul(0.055).mul(this.snow.mul(0.8).oneMinus());

    return material;
  }

  private createShadowMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });

    const aShadow = attribute<'vec4'>('aShadow', 'vec4');
    material.positionNode = vec3(
      positionGeometry.x.mul(aShadow.w).add(aShadow.x),
      aShadow.y,
      positionGeometry.z.mul(aShadow.w).add(aShadow.z)
    );

    const disc = texture(getShadowTexture(), uv());
    material.colorNode = color('#0b1f14');
    material.opacityNode = disc.a.mul(0.62).mul(this.snow.mul(0.45).oneMinus());

    return material;
  }
}
