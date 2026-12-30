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
  floor,
  max,
  mix,
  mod,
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
  vec4
} from 'three/tsl';
import { seededRandom } from '../src/app/villageLayout';
import type { Palette, TownLook } from '../src/config/labConfig';
import type { TownOrder, TownWeather } from '../src/engine/TownCompany';
import type { Place } from './routes';

type FoliageStyleId = 'ancient_woodland' | 'northern_taiga' | 'grim_bog' | 'cozy_village';

interface FoliageProfile {
  readonly id: FoliageStyleId;
  readonly heightScale: number;
  readonly radiusScale: number;
  readonly hedgeHeightScale: number;
  readonly hedgeRadiusScale: number;
  readonly bloomChance: number;
  readonly vineChanceCorner: number;
  readonly vineChanceWall: number;
  readonly vineMaxHeight: readonly [number, number];
  readonly coreDarken: number;
  /** Atlas quadrant selection weights: [woodland(0), ivy(1), laurel(2), bramble(3)]. */
  readonly atlasWeights: readonly [number, number, number, number];
}

const FOLIAGE_PROFILES: Readonly<Record<FoliageStyleId, FoliageProfile>> = {
  ancient_woodland: {
    id: 'ancient_woodland',
    heightScale: 1.25,
    radiusScale: 1.12,
    hedgeHeightScale: 1.18,
    hedgeRadiusScale: 1.08,
    bloomChance: 0.52,
    vineChanceCorner: 0.88,
    vineChanceWall: 0.75,
    vineMaxHeight: [1.8, 3.6],
    coreDarken: 0.05,
    atlasWeights: [0.3, 0.28, 0.34, 0.08]
  },
  northern_taiga: {
    id: 'northern_taiga',
    heightScale: 0.65,
    radiusScale: 1.15,
    hedgeHeightScale: 0.74,
    hedgeRadiusScale: 1.14,
    bloomChance: 0.15,
    vineChanceCorner: 0.16,
    vineChanceWall: 0.06,
    vineMaxHeight: [0.9, 1.5],
    coreDarken: 0.02,
    atlasWeights: [0.24, 0.06, 0.52, 0.18]
  },
  grim_bog: {
    id: 'grim_bog',
    heightScale: 0.88,
    radiusScale: 1.18,
    hedgeHeightScale: 0.9,
    hedgeRadiusScale: 1.16,
    bloomChance: 0.18,
    vineChanceCorner: 0.42,
    vineChanceWall: 0.22,
    vineMaxHeight: [1.0, 2.0],
    coreDarken: 0.08,
    atlasWeights: [0.1, 0.08, 0.16, 0.66]
  },
  cozy_village: {
    id: 'cozy_village',
    heightScale: 1.0,
    radiusScale: 1.0,
    hedgeHeightScale: 1.0,
    hedgeRadiusScale: 1.0,
    bloomChance: 0.62,
    vineChanceCorner: 0.8,
    vineChanceWall: 0.48,
    vineMaxHeight: [1.5, 3.2],
    coreDarken: 0.0,
    atlasWeights: [0.3, 0.18, 0.32, 0.2]
  }
};

/** Derives a biome- and people-specific understory profile from TownLook without breaking palette-driven shading. */
function foliageProfileOf(look: TownLook): FoliageProfile {
  const { trees, plants, rocks } = look;
  if (trees.includes('dead') || plants.includes('bramble_bush')) {
    return FOLIAGE_PROFILES.grim_bog;
  }
  if (trees.includes('ancient_oak') || plants.includes('fern_lady') || rocks.moss >= 0.65) {
    return FOLIAGE_PROFILES.ancient_woodland;
  }
  if (
    plants.includes('dwarf_birch') ||
    (trees.length > 0 && trees.every((id) => id === 'spruce' || id === 'pine' || id === 'larch' || id === 'fir'))
  ) {
    return FOLIAGE_PROFILES.northern_taiga;
  }
  return FOLIAGE_PROFILES.cozy_village;
}

/** Picks a normalized phase in [0, 1) targeting one of the 4 atlas quadrants according to weighted probabilities. */
function pickAtlasPhase(weights: readonly [number, number, number, number], random: () => number): number {
  const r = random();
  let acc = 0;
  for (let q = 0; q < 4; q += 1) {
    acc += weights[q] ?? 0.25;
    if (r <= acc || q === 3) {
      return q * 0.25 + 0.01 + random() * 0.23;
    }
  }
  return random();
}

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

type LeafLayer = 'back' | 'mid' | 'front';

/**
 * Helper to cast a subtle leaf-over-leaf shadow onto already-drawn layers underneath
 * (clipped via source-atop so no dark halo ever bleeds into transparent card edges),
 * then fill and detail a single botanical leaf blade with crisp edge definition and midrib.
 */
function paintLeafPath(
  ctx: CanvasRenderingContext2D,
  tracePath: () => void,
  length: number,
  width: number,
  layer: LeafLayer,
  curve: number,
  veins = false
): void {
  // Cast a soft subtle dark shadow halo onto lower leaf layers only (strictly clipped to existing alpha)
  if (layer !== 'back') {
    const shadowOffsetX = layer === 'front' ? 2.6 : 2.0;
    const shadowOffsetY = layer === 'front' ? 3.8 : 3.0;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.translate(shadowOffsetX, shadowOffsetY);
    tracePath();
    ctx.fillStyle = layer === 'front' ? 'rgba(18, 32, 24, 0.34)' : 'rgba(16, 28, 22, 0.38)';
    ctx.fill();
    ctx.lineWidth = Math.max(2.6, width * 0.14);
    ctx.strokeStyle = layer === 'front' ? 'rgba(18, 32, 24, 0.18)' : 'rgba(16, 28, 22, 0.22)';
    ctx.stroke();
    ctx.restore();
  }

  tracePath();

  const grad = ctx.createLinearGradient(0, 0, curve * width * 0.35, -length);
  if (layer === 'back') {
    // Back layer: shaded deeper cool leaf tone centered on rgb(105, 120, 108)
    grad.addColorStop(0, 'rgb(84, 98, 88)');
    grad.addColorStop(0.54, 'rgb(105, 120, 108)');
    grad.addColorStop(1, 'rgb(122, 138, 124)');
  } else if (layer === 'mid') {
    // Mid layer: clear intermediate leaf tone centered on rgb(165, 182, 162)
    grad.addColorStop(0, 'rgb(134, 150, 134)');
    grad.addColorStop(0.52, 'rgb(165, 182, 162)');
    grad.addColorStop(1, 'rgb(188, 204, 182)');
  } else {
    // Front sunlit layer: luminous bright-to-base leaf gradient centered on rgb(228, 242, 218)
    grad.addColorStop(0, 'rgb(184, 202, 178)');
    grad.addColorStop(0.46, 'rgb(224, 238, 212)');
    grad.addColorStop(1, 'rgb(242, 252, 228)');
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp subtle edge contour so overlapping individual leaves separate cleanly
  ctx.strokeStyle =
    layer === 'back'
      ? 'rgba(22, 38, 28, 0.34)'
      : layer === 'mid'
        ? 'rgba(30, 48, 36, 0.26)'
        : 'rgba(44, 64, 46, 0.20)';
  ctx.lineWidth = Math.max(0.95, width * 0.036);
  ctx.stroke();

  // Delicate curved central midrib highlight
  const midCurveX = curve * width * 0.42;
  const tipX = curve * width * 0.36;
  ctx.beginPath();
  ctx.moveTo(0, -length * 0.08);
  ctx.quadraticCurveTo(midCurveX * 0.55, -length * 0.48, tipX * 0.85, -length * 0.86);
  ctx.strokeStyle =
    layer === 'back'
      ? 'rgba(156, 172, 154, 0.16)'
      : layer === 'mid'
        ? 'rgba(218, 232, 206, 0.25)'
        : 'rgba(252, 255, 242, 0.42)';
  ctx.lineWidth = Math.max(0.9, width * 0.044);
  ctx.lineCap = 'round';
  ctx.stroke();

  if (veins) {
    ctx.strokeStyle =
      layer === 'front'
        ? 'rgba(246, 252, 234, 0.20)'
        : layer === 'mid'
          ? 'rgba(212, 226, 200, 0.13)'
          : 'rgba(150, 166, 148, 0.08)';
    ctx.lineWidth = Math.max(0.65, width * 0.024);
    for (let i = 1; i <= 3; i += 1) {
      const t = 0.22 + i * 0.18;
      const y = -length * t;
      const cx = midCurveX * t * 0.72;
      const span = width * (0.34 - i * 0.05);
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx + span, y - length * 0.09);
      ctx.moveTo(cx, y);
      ctx.lineTo(cx - span, y - length * 0.09);
      ctx.stroke();
    }
  }
}

/** Draws a slender, gracefully curved pointed botanical leaf blade. */
function drawPointedLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  length: number,
  width: number,
  layer: LeafLayer,
  curve = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const tipX = curve * width * 0.36;
  const bendX = curve * width * 0.42;
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      width * 0.50 + bendX * 0.35,
      -length * 0.24,
      width * 0.42 + bendX * 0.85,
      -length * 0.70,
      tipX,
      -length
    );
    ctx.bezierCurveTo(
      -width * 0.42 + bendX * 0.85,
      -length * 0.70,
      -width * 0.50 + bendX * 0.35,
      -length * 0.24,
      0,
      0
    );
    ctx.closePath();
  };

  paintLeafPath(ctx, trace, length, width, layer, curve, layer === 'front');
  ctx.restore();
}

/** Draws a slender serrated bramble / wild-rose leaflet with crisp toothed margins and sharp curved apex. */
function drawSerratedLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  length: number,
  width: number,
  layer: LeafLayer,
  curve = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const teeth = 4;
  const bendX = curve * width * 0.36;
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 1; i <= teeth; i += 1) {
      const t0 = (i - 0.5) / (teeth + 0.65);
      const t1 = i / (teeth + 0.65);
      const env0 = Math.sin(t0 * Math.PI);
      const env1 = Math.sin(t1 * Math.PI);
      ctx.lineTo(width * 0.50 * env0 + bendX * t0, -length * t0);
      ctx.lineTo(width * 0.38 * env1 + bendX * t1, -length * (t1 - 0.03));
    }
    ctx.lineTo(bendX, -length);
    for (let i = teeth; i >= 1; i -= 1) {
      const t0 = (i - 0.5) / (teeth + 0.65);
      const t1 = i / (teeth + 0.65);
      const env0 = Math.sin(t0 * Math.PI);
      const env1 = Math.sin(t1 * Math.PI);
      ctx.lineTo(-width * 0.38 * env1 + bendX * t1, -length * (t1 - 0.03));
      ctx.lineTo(-width * 0.50 * env0 + bendX * t0, -length * t0);
    }
    ctx.closePath();
  };

  paintLeafPath(ctx, trace, length, width, layer, curve, true);
  ctx.restore();
}

/** Draws a graceful woodland beech / hazel leaf with tapered shoulders, fine pointed tip, and lateral veins. */
function drawWoodlandLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  length: number,
  width: number,
  layer: LeafLayer,
  curve = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const tipX = curve * width * 0.32;
  const bendX = curve * width * 0.38;
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      width * 0.60 + bendX * 0.3,
      -length * 0.18,
      width * 0.62 + bendX * 0.78,
      -length * 0.60,
      width * 0.16 + tipX * 0.88,
      -length * 0.84
    );
    ctx.quadraticCurveTo(width * 0.06 + tipX * 0.96, -length * 0.92, tipX, -length);
    ctx.quadraticCurveTo(-width * 0.06 + tipX * 0.96, -length * 0.92, -width * 0.16 + tipX * 0.88, -length * 0.84);
    ctx.bezierCurveTo(
      -width * 0.62 + bendX * 0.78,
      -length * 0.60,
      -width * 0.60 + bendX * 0.3,
      -length * 0.18,
      0,
      0
    );
    ctx.closePath();
  };

  paintLeafPath(ctx, trace, length, width, layer, curve, true);
  ctx.restore();
}

/** Draws a 3-lobed woodland climbing-ivy leaf with crisp pointed tips. */
function drawIvyLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  length: number,
  width: number,
  layer: LeafLayer,
  curve = 0
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const tipX = curve * width * 0.25;
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    // Right lateral lobe
    ctx.quadraticCurveTo(width * 0.38, -length * 0.08, width * 0.58, -length * 0.34);
    ctx.quadraticCurveTo(width * 0.36, -length * 0.46, width * 0.24, -length * 0.56);
    // Central pointed lobe
    ctx.quadraticCurveTo(width * 0.20 + tipX * 0.6, -length * 0.78, tipX, -length);
    ctx.quadraticCurveTo(-width * 0.20 + tipX * 0.6, -length * 0.78, -width * 0.24, -length * 0.56);
    // Left lateral lobe
    ctx.quadraticCurveTo(-width * 0.36, -length * 0.46, -width * 0.58, -length * 0.34);
    ctx.quadraticCurveTo(-width * 0.38, -length * 0.08, 0, 0);
    ctx.closePath();
  };

  paintLeafPath(ctx, trace, length, width, layer, curve, layer === 'front');
  ctx.restore();
}

/**
 * Procedural 512x512 2x2 botanical leaf-sprig atlas (4 distinct 256x256 3-layer silhouettes):
 * - (0,0) Slender curved laurel / hawthorn sprig
 * - (1,0) Fine serrated bramble / wild-rose spray
 * - (0,1) Graceful woodland beech / hazel spray
 * - (1,1) Trailing climbing-ivy sprig
 */
function getSprigTexture(): THREE.CanvasTexture {
  if (cachedSprigTexture) return cachedSprigTexture;
  const size = 512;
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    const drawQuadrant = (qx: number, qy: number, render: (cx: number, cy: number) => void): void => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(qx + 4, qy + 4, cell - 8, cell - 8);
      ctx.clip();
      render(qx + cell * 0.5, qy + cell * 0.52);
      ctx.restore();
    };

    // Quadrant (0, 0): Lush overlapping laurel / hawthorn foliage bed (16 tightly shingled ovate leaves, 3 depth layers)
    drawQuadrant(0, 0, (cx, cy) => {
      // Back shaded layer (6 broad overlapping leaves filling the inner heart & lower silhouette)
      drawPointedLeaf(ctx, cx - 26, cy + 44, -0.45, 92, 52, 'back', -0.18);
      drawPointedLeaf(ctx, cx + 26, cy + 44, 0.42, 92, 52, 'back', 0.18);
      drawPointedLeaf(ctx, cx - 16, cy + 20, -1.28, 86, 48, 'back', -0.22);
      drawPointedLeaf(ctx, cx + 16, cy + 20, 1.24, 86, 48, 'back', 0.22);
      drawPointedLeaf(ctx, cx - 18, cy - 16, -2.28, 82, 46, 'back', -0.16);
      drawPointedLeaf(ctx, cx + 18, cy - 16, 2.24, 82, 46, 'back', 0.16);

      // Mid layer (5 dense curved leaves bridging the center & casting depth shadows)
      drawPointedLeaf(ctx, cx - 4, cy + 48, -0.06, 94, 50, 'mid', -0.14);
      drawPointedLeaf(ctx, cx - 28, cy + 28, -0.78, 86, 46, 'mid', -0.20);
      drawPointedLeaf(ctx, cx + 28, cy + 28, 0.76, 86, 46, 'mid', 0.20);
      drawPointedLeaf(ctx, cx - 22, cy - 6, -1.76, 78, 44, 'mid', -0.18);
      drawPointedLeaf(ctx, cx + 22, cy - 6, 1.72, 78, 44, 'mid', 0.18);

      // Front sunlit layer (5 crisp pointed leaves overlapping the crown & heart)
      drawPointedLeaf(ctx, cx - 18, cy + 32, -0.34, 84, 42, 'front', -0.18);
      drawPointedLeaf(ctx, cx + 18, cy + 30, 0.32, 84, 42, 'front', 0.18);
      drawPointedLeaf(ctx, cx + 2, cy + 16, 0.04, 88, 44, 'front', 0.12);
      drawPointedLeaf(ctx, cx - 24, cy + 8, -1.04, 74, 38, 'front', -0.20);
      drawPointedLeaf(ctx, cx + 24, cy + 8, 1.02, 74, 38, 'front', 0.20);
    });

    // Quadrant (1, 0): Dense serrated bramble / wild-rose cluster (15 tightly overlapped serrated leaves, 3 depth layers)
    drawQuadrant(cell, 0, (cx, cy) => {
      // Back shaded layer (5 broad overlapping serrated leaves filling the core)
      drawSerratedLeaf(ctx, cx - 24, cy + 44, -0.44, 90, 56, 'back', -0.16);
      drawSerratedLeaf(ctx, cx + 24, cy + 44, 0.40, 90, 56, 'back', 0.16);
      drawSerratedLeaf(ctx, cx - 16, cy + 16, -1.32, 84, 52, 'back', -0.20);
      drawSerratedLeaf(ctx, cx + 16, cy + 16, 1.28, 84, 52, 'back', 0.20);
      drawSerratedLeaf(ctx, cx, cy - 20, 3.08, 80, 50, 'back', 0.12);

      // Mid layer (5 staggered overlapping leaflets)
      drawSerratedLeaf(ctx, cx - 2, cy + 46, -0.04, 92, 54, 'mid', -0.12);
      drawSerratedLeaf(ctx, cx - 26, cy + 26, -0.82, 82, 48, 'mid', -0.18);
      drawSerratedLeaf(ctx, cx + 26, cy + 26, 0.80, 82, 48, 'mid', 0.18);
      drawSerratedLeaf(ctx, cx - 20, cy - 10, -1.86, 76, 46, 'mid', -0.16);
      drawSerratedLeaf(ctx, cx + 20, cy - 10, 1.82, 76, 46, 'mid', 0.16);

      // Front sunlit layer (5 crisp serrated crown leaves)
      drawSerratedLeaf(ctx, cx - 16, cy + 30, -0.32, 82, 46, 'front', -0.16);
      drawSerratedLeaf(ctx, cx + 16, cy + 30, 0.30, 82, 46, 'front', 0.16);
      drawSerratedLeaf(ctx, cx, cy + 12, 0.02, 86, 48, 'front', 0.10);
      drawSerratedLeaf(ctx, cx - 22, cy + 4, -1.08, 72, 42, 'front', -0.18);
      drawSerratedLeaf(ctx, cx + 22, cy + 4, 1.06, 72, 42, 'front', 0.18);
    });

    // Quadrant (0, 1): Lush woodland beech / hazel foliage bed (15 broad overlapping leaves, 3 depth layers)
    drawQuadrant(0, cell, (cx, cy) => {
      // Back shaded layer (5 broad leaves sealing the interior)
      drawWoodlandLeaf(ctx, cx - 24, cy + 42, -0.46, 92, 60, 'back', -0.16);
      drawWoodlandLeaf(ctx, cx + 24, cy + 42, 0.42, 92, 60, 'back', 0.16);
      drawWoodlandLeaf(ctx, cx - 14, cy + 16, -1.30, 84, 56, 'back', -0.18);
      drawWoodlandLeaf(ctx, cx + 14, cy + 16, 1.26, 84, 56, 'back', 0.18);
      drawWoodlandLeaf(ctx, cx, cy - 18, 3.06, 82, 54, 'back', -0.10);

      // Mid layer (5 dense shingled woodland leaves)
      drawWoodlandLeaf(ctx, cx - 4, cy + 46, -0.05, 94, 58, 'mid', 0.12);
      drawWoodlandLeaf(ctx, cx - 26, cy + 24, -0.84, 82, 52, 'mid', -0.16);
      drawWoodlandLeaf(ctx, cx + 26, cy + 24, 0.80, 82, 52, 'mid', 0.16);
      drawWoodlandLeaf(ctx, cx - 18, cy - 8, -1.84, 78, 50, 'mid', -0.14);
      drawWoodlandLeaf(ctx, cx + 18, cy - 8, 1.80, 78, 50, 'mid', 0.14);

      // Front sunlit layer (5 luminous veined crown leaves)
      drawWoodlandLeaf(ctx, cx - 16, cy + 28, -0.34, 84, 50, 'front', -0.14);
      drawWoodlandLeaf(ctx, cx + 16, cy + 28, 0.30, 84, 50, 'front', 0.14);
      drawWoodlandLeaf(ctx, cx + 2, cy + 12, 0.04, 86, 52, 'front', -0.08);
      drawPointedLeaf(ctx, cx - 22, cy + 6, -1.04, 74, 40, 'front', -0.18);
      drawPointedLeaf(ctx, cx + 22, cy + 6, 1.00, 74, 40, 'front', 0.18);
    });

    // Quadrant (1, 1): Dense trailing woodland ivy cluster (15 overlapping lobed & ovate leaves, 3 depth layers)
    drawQuadrant(cell, cell, (cx, cy) => {
      // Back shaded layer (5 broad ivy & pointed leaves filling the center)
      drawIvyLeaf(ctx, cx - 24, cy + 42, -0.44, 90, 62, 'back', -0.14);
      drawIvyLeaf(ctx, cx + 24, cy + 42, 0.42, 90, 62, 'back', 0.14);
      drawIvyLeaf(ctx, cx - 14, cy + 16, -1.30, 84, 58, 'back', -0.16);
      drawIvyLeaf(ctx, cx + 14, cy + 16, 1.26, 84, 58, 'back', 0.16);
      drawPointedLeaf(ctx, cx, cy - 18, 3.06, 82, 48, 'back', 0.12);

      // Mid layer (5 lush overlapping ivy leaves)
      drawIvyLeaf(ctx, cx - 2, cy + 46, -0.04, 92, 60, 'mid', 0.10);
      drawPointedLeaf(ctx, cx - 26, cy + 24, -0.82, 82, 46, 'mid', -0.18);
      drawPointedLeaf(ctx, cx + 26, cy + 24, 0.80, 82, 46, 'mid', 0.18);
      drawIvyLeaf(ctx, cx - 18, cy - 8, -1.84, 76, 54, 'mid', -0.14);
      drawIvyLeaf(ctx, cx + 18, cy - 8, 1.80, 76, 54, 'mid', 0.14);

      // Front sunlit layer (5 crisp overlapping ivy & ovate crown leaves)
      drawIvyLeaf(ctx, cx - 14, cy + 28, -0.30, 84, 54, 'front', -0.12);
      drawIvyLeaf(ctx, cx + 16, cy + 26, 0.32, 82, 52, 'front', 0.12);
      drawIvyLeaf(ctx, cx, cy + 10, 0.04, 84, 56, 'front', -0.08);
      drawPointedLeaf(ctx, cx - 22, cy + 6, -1.02, 72, 38, 'front', -0.16);
      drawPointedLeaf(ctx, cx + 22, cy + 6, 1.00, 72, 38, 'front', 0.16);
    });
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

/** Low-poly unit inner bush core dome (80 tris per lobe) as InstancedBufferGeometry. */
function createCoreDome(): THREE.InstancedBufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const geom = new THREE.InstancedBufferGeometry();
  const index = ico.getIndex();
  if (index) geom.setIndex(index);
  geom.setAttribute('position', ico.getAttribute('position'));
  geom.setAttribute('normal', ico.getAttribute('normal'));
  ico.dispose();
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
  profile: FoliageProfile,
  toStreet: (x: number, z: number) => number,
  random: () => number
): Lobe[] {
  const lobes: Lobe[] = [];
  const centers: Place[] = [];

  const isNearProp = (px: number, pz: number): boolean =>
    plan.props.some((prop) => Math.hypot(prop.x - px, prop.z - pz) < 3.0);

  const isNearHouse = (px: number, pz: number): boolean =>
    plan.houses.some((house) => Math.hypot(house.x - px, house.z - pz) < 7.5);

  // Distinguish a tall central market hall (footprint extends past r > 4.5m) from a plaza fountain/statue
  let hasTallCentralHall = false;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const sx = Math.cos(a) * 4.6;
    const sz = Math.sin(a) * 4.6;
    if (!isNearProp(sx, sz) && away(sx, sz) <= 0.05) {
      hasTallCentralHall = true;
      break;
    }
  }

  const canClimbWall = (px: number, pz: number): boolean => {
    if (isNearProp(px, pz)) return false;
    if (isNearHouse(px, pz)) return true;
    return hasTallCentralHall && Math.hypot(px, pz) < Math.min(plan.plaza, 11.5);
  };

  const placeCluster = (x: number, z: number, wallDist: number, minGap: number, preferCorner: boolean): boolean => {
    if (centers.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < minGap)) return false;

    centers.push([x, z]);
    const puffCount = preferCorner ? 3 + (random() < 0.45 ? 1 : 0) : 2 + Math.floor(random() * 2);
    const baseTint = random();
    const basePhase = random();
    const hasBlooms = random() < profile.bloomChance;
    const vineProb = preferCorner ? profile.vineChanceCorner : profile.vineChanceWall;
    const growVines = wallDist < 0.85 && canClimbWall(x, z) && random() < vineProb;
    const [nx, nz] = wallGradient(away, x, z);
    const tx = -nz;
    const tz = nx;

    for (let p = 0; p < puffCount; p += 1) {
      let lx = x;
      let lz = z;
      if (p > 0) {
        // Fan secondary flanking cushions along the wall tangent and slightly outward to frame the primary anchor shrub
        const side = p % 2 === 1 ? 1 : -1;
        const along = (0.48 + random() * 0.48) * side * (p >= 3 ? 0.72 : 1);
        const out = (random() - 0.22) * 0.36;
        lx = x + tx * along + nx * out;
        lz = z + tz * along + nz * out;
        const subWall = away(lx, lz);
        if (subWall < 0.12 || (subWall > 0.75 && toStreet(lx, lz) < 2.15)) continue;
      }

      // Pair a taller sculpted anchor shrub (1.1-1.7m) with low flanking cushions (0.45-0.75m), scaled by biome style
      const rawRadius = p === 0 ? (preferCorner ? 0.82 + random() * 0.38 : 0.72 + random() * 0.36) : 0.5 + random() * 0.34;
      const rawHeight = p === 0 ? (preferCorner ? 1.25 + random() * 0.45 : 1.08 + random() * 0.48) : 0.45 + random() * 0.3;
      const radius = Math.min(1.52, Math.max(0.42, rawRadius * profile.radiusScale));
      const height = Math.min(2.2, Math.max(0.34, rawHeight * profile.heightScale));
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
        cards: Math.round(62 + radius * 52),
        cardScale: [0.23, 0.37],
        blooms: hasBlooms && (p === 0 || random() < 0.65),
        vineAnchor: p === 0 && growVines && canClimbWall(lx, lz) ? { x: lx, z: lz, groundY } : undefined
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
  profile: FoliageProfile,
  woods: readonly Place[],
  toStreet: (x: number, z: number) => number,
  random: () => number
): Lobe[] {
  const lobes: Lobe[] = [];
  const centers: Place[] = [];
  const targetClusters = Math.round(130 * greenery);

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
        ? Math.min(4.6, Math.max(1.25, (1.65 + random() * 1.45) * sizeMult * scaleDrop * profile.hedgeRadiusScale))
        : (0.82 + random() * 0.78) * scaleDrop * profile.hedgeRadiusScale;
      const height = tallUnderstory
        ? Math.min(5.6, Math.max(0.95, (1.85 + random() * 1.85) * sizeMult * scaleDrop * profile.hedgeHeightScale))
        : (0.95 + random() * 1.1) * scaleDrop * profile.hedgeHeightScale;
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
        cards: tallUnderstory ? Math.round(24 + radius * 4.5) : Math.round(28 + radius * 8),
        cardScale: tallUnderstory ? [0.48, 0.76] : [0.3, 0.46],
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
  private readonly dusk = uniform(0);
  private readonly time = uniform(0);
  private readonly shadeCol = uniform(new THREE.Color('#35453a'));
  private readonly grassDarkCol = uniform(new THREE.Color('#4d5433'));
  private readonly grassLightCol = uniform(new THREE.Color('#968a50'));
  private readonly airCol = uniform(new THREE.Color('#e6c79a'));
  private readonly coreDarken = uniform(0);
  private activePalette: Palette | null = null;

  private coreMesh: THREE.Mesh | null = null;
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
    this.grassDarkCol.value.set(palette?.grass[0] ?? '#4d5433');
    this.grassLightCol.value.set(palette?.grass[1] ?? '#968a50');
    this.airCol.value.set(palette?.air ?? '#e6c79a');
  }

  public settle(order: TownOrder, woods: readonly Place[], toStreet: (x: number, z: number) => number): void {
    this.clear();
    if (order.greenery <= 0) return;

    const profile = foliageProfileOf(order.look);
    this.coreDarken.value = profile.coreDarken;

    const random = seededRandom(order.seed * 41 + 19);
    const foundation = collectFoundationLobes(order, profile, toStreet, random);
    const hedges = collectPerimeterHedgeLobes(order, profile, woods, toStreet, random);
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

    const corePositions = new Float32Array(lobes.length * 4);
    const coreScales = new Float32Array(lobes.length * 4);
    const coreShades = new Float32Array(lobes.length);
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

        // Project tightly onto ~10cm off the wall surface so vines hug masonry & timber
        const wallDist = order.away(vx, vz);
        if (wallDist > 0.95) break;
        if (order.plan.props.some((prop) => Math.hypot(prop.x - vx, prop.z - vz) < 1.8)) break;
        const targetDist = 0.10;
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
        if (snappedDist < 0.02 || snappedDist > 0.65) break;
        vx -= nx * (snappedDist - targetDist);
        vz -= nz * (snappedDist - targetDist);

        const py = groundY + h;
        const nLen = Math.hypot(nx * 0.85, 0.45, nz * 0.85) || 1;
        const vnx = (nx * 0.85) / nLen;
        const vny = 0.45 / nLen;
        const vnz = (nz * 0.85) / nLen;

        // Taper leaf clusters gently toward the climbing tip
        const tipTaper = 1 - t * 0.32;
        const cardsHere = t > 0.84 ? 1 : random() < 0.62 ? 2 : 1;
        for (let c = 0; c < cardsHere; c += 1) {
          const jitterT = (random() - 0.5) * 0.13;
          const jitterY = (random() - 0.5) * 0.08;
          const cx = vx + tx * jitterT + nx * (0.02 + random() * 0.04);
          const cy = py + jitterY;
          const cz = vz + tz * jitterT + nz * (0.02 + random() * 0.04);
          const scale = (0.14 + random() * 0.09) * tipTaper;
          const roll = random() * Math.PI * 2;
          const heightAO = Math.min(0.96, 0.48 + t * 0.48);
          const radialDepth = Math.min(0.96, 0.52 + t * 0.44);

          const cardPhase =
            profile.id === 'grim_bog'
              ? random() < 0.75
                ? 0.76 + random() * 0.23
                : 0.26 + random() * 0.23
              : random() < 0.75
                ? 0.26 + random() * 0.23
                : 0.51 + random() * 0.23;
          vineCenters.push(cx, cy, cz, scale);
          vineNormals.push(vnx, vny, vnz, roll);
          vineTones.push(heightAO, Math.min(1, Math.max(0, tint + (random() - 0.5) * 0.16)), cardPhase, radialDepth);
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

      // Deep shaded inner core dome strictly buried inside foundation bushes (0.46x); disabled on treeline hedges so no bald boulders show
      const coreFactor = lobe.shadeBias >= 0.9 ? 0.46 : 0;
      corePositions.set([lobe.x, lobe.y, lobe.z, lobe.phase], li * 4);
      coreScales.set([lobe.rx * coreFactor, lobe.ry * coreFactor, lobe.rz * coreFactor, lobe.tint], li * 4);
      coreShades[li] = lobe.shadeBias;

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

        // Place leaf cards outside the 0.46x inner core (0.55 -> 1.02) so the foliage shell completely blankets the dome
        const rFrac = 0.55 + 0.47 * Math.pow(random(), 0.55);
        const px = lobe.x + nx * lobe.rx * rFrac;
        const py = Math.max(groundY + 0.06, lobe.y + ny * lobe.ry * rFrac);
        const pz = lobe.z + nz * lobe.rz * rFrac;

        // Smooth outward bent spherical normal from lobe center
        const nLen = Math.hypot(nx, ny + 0.22, nz) || 1;
        const lnx = nx / nLen;
        const lny = (ny + 0.22) / nLen;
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
        leafTones.set([heightAO, tint, pickAtlasPhase(profile.atlasWeights, random), radialDepth], cardIndex * 4);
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
        const stemCount = random() < 0.65 ? 2 : 1;
        const [nx, nz] = wallGradient(order.away, lobe.vineAnchor.x, lobe.vineAnchor.z);
        const tx = -nz;
        const tz = nx;
        const [minVineH, maxVineH] = profile.vineMaxHeight;
        for (let s = 0; s < stemCount; s += 1) {
          const offset = stemCount === 1 ? 0 : (s === 0 ? -1 : 1) * (0.20 + random() * 0.28);
          const maxH = Math.min(2.05, minVineH + random() * (maxVineH - minVineH));
          growVineStem(
            lobe.vineAnchor.x + tx * offset,
            lobe.vineAnchor.z + tz * offset,
            lobe.vineAnchor.groundY,
            0.28,
            maxH,
            lobe.tint,
            (lobe.phase + s * 0.31) % 1,
            lobe.blooms || random() < profile.bloomChance * 0.6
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

    // 1b. Solid shaded inner core domes (1 instanced draw call, 80 tris per lobe) to eliminate see-through holes
    const coreGeom = createCoreDome();
    coreGeom.setAttribute('aCorePos', new THREE.InstancedBufferAttribute(corePositions, 4));
    coreGeom.setAttribute('aCoreScale', new THREE.InstancedBufferAttribute(coreScales, 4));
    coreGeom.setAttribute('aCoreShade', new THREE.InstancedBufferAttribute(coreShades, 1));
    coreGeom.instanceCount = lobes.length;
    this.coreMesh = new THREE.Mesh(coreGeom, this.createCoreMaterial());
    this.coreMesh.name = 'bush-cores';
    this.coreMesh.castShadow = false;
    this.coreMesh.receiveShadow = false;
    this.coreMesh.frustumCulled = false;
    this.object.add(this.coreMesh);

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

  public setWeather({ snow, sun, dusk }: TownWeather & { readonly dusk?: number }): void {
    this.snow.value = snow;
    this.sunDirection.value.copy(sun).normalize();
    const derivedDusk = Math.max(0, Math.min(1, (0.3 - this.sunDirection.value.y) / 0.24));
    this.dusk.value = typeof dusk === 'number' ? Math.max(0, Math.min(1, dusk)) : derivedDusk;
  }

  public update(seconds: number): void {
    this.time.value += seconds;
  }

  public clear(): void {
    for (const mesh of [this.coreMesh, this.leafMesh, this.vineMesh, this.blossomMesh, this.shadowMesh]) {
      if (!mesh) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) m.dispose();
      } else {
        mesh.material.dispose();
      }
    }
    this.coreMesh = null;
    this.leafMesh = null;
    this.vineMesh = null;
    this.blossomMesh = null;
    this.shadowMesh = null;
  }

  private createCoreMaterial(): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({
      roughness: 1.0,
      metalness: 0
    });

    const aCorePos = attribute<'vec4'>('aCorePos', 'vec4');
    const aCoreScale = attribute<'vec4'>('aCoreScale', 'vec4');
    const shadeBias = attribute<'float'>('aCoreShade', 'float');

    const phase = aCorePos.w;
    const tint = aCoreScale.w;

    const swayMask = clamp(positionGeometry.y.mul(0.5).add(0.5), float(0), float(1));
    const sway = sin(this.time.mul(1.7).add(phase.mul(6.28318)).add(aCorePos.x.mul(0.45))).mul(0.014).mul(swayMask);
    material.positionNode = aCorePos.xyz.add(vec3(sway, 0, sway.mul(0.55))).add(positionGeometry.mul(aCoreScale.xyz));

    // Smooth analytic ellipsoid normal so the low-poly icosahedron shades as a soft velvety interior volume
    const lobeNormal = normalize(positionGeometry.div(max(aCoreScale.xyz, vec3(0.01))));
    material.normalNode = transformNormalToView(lobeNormal).normalize();

    const wrapSun = pow(clamp(dot(lobeNormal, this.sunDirection).mul(0.5).add(0.5), float(0), float(1)), float(1.15));
    const verticalAO = smoothstep(-0.75, 0.85, lobeNormal.y);
    const perimeterFactor = smoothstep(float(0.88), float(0.62), shadeBias);

    // Deep mossy interior shadow ramp (coreShadowCol -> shadowCol) wrapped by sunDirection
    const coreShadowCol = this.shadeCol.rgb.mul(mix(vec3(0.44, 0.54, 0.49), vec3(0.54, 0.64, 0.55), tint));
    const shadowCol = mix(this.shadeCol.rgb, this.grassDarkCol.rgb, float(0.28).add(tint.mul(0.14))).mul(vec3(0.78, 0.90, 0.80));
    const coreAO = mix(float(0.42).sub(this.coreDarken), float(0.86), verticalAO.mul(0.55).add(wrapSun.mul(0.45)));
    const baseCoreCol = mix(coreShadowCol, shadowCol, wrapSun.mul(0.72).add(verticalAO.mul(0.28))).mul(coreAO);

    const deepWoodland = mix(baseCoreCol, this.shadeCol.rgb.mul(vec3(0.70, 0.84, 0.76)), float(0.38)).mul(vec3(0.78, 0.88, 0.83));
    const shadedCoreCol = mix(baseCoreCol, deepWoodland, perimeterFactor).mul(mix(float(1.0), shadeBias, float(0.55)));

    const snowMask = smoothstep(0.45, 0.92, lobeNormal.y).mul(this.snow).mul(0.65);
    const weatheredCol = mix(shadedCoreCol, color('#dce4ee'), snowMask);

    const daylight = clamp(float(1.0).sub(this.dusk.mul(0.90)), float(0.10), float(1.0));
    const camDist = cameraPosition.sub(aCorePos.xyz).length();
    const hazeFactor = smoothstep(float(28), float(76), camDist).mul(0.16).mul(mix(float(1.0), float(0.35), this.dusk));
    const hazeCol = mix(this.airCol, this.shadeCol.rgb, float(0.45));
    material.colorNode = mix(weatheredCol, hazeCol, hazeFactor);

    const shadowBounce = this.shadeCol.rgb.mul(float(0.10).mul(mix(float(1.0), float(0.30), wrapSun)).mul(shadeBias));
    const notSnow = this.snow.mul(0.8).oneMinus();
    const airLift = hazeCol.mul(hazeFactor.mul(0.15));
    material.emissiveNode = shadowBounce.mul(notSnow).add(airLift).mul(daylight);

    return material;
  }

  private createLeafMaterial(): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      alphaTest: 0.34,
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
      .mul(0.026)
      .mul(heightAO)
      .mul(radialDepth);
    const billboardOffset = cameraWorldMatrix.mul(vec4(rx, ry, 0, 0)).xyz.mul(aCenter.w);
    material.positionNode = aCenter.xyz.add(vec3(sway, 0, sway.mul(0.55))).add(billboardOffset);

    // Smooth bent spherical lobe normal so every bush shades as one continuous velvety volume with full IBL fill
    const lobeNormal = normalize(aNormal.xyz);
    material.normalNode = transformNormalToView(lobeNormal).normalize();

    // Pick 1 of 4 botanical sprig silhouettes from the 2x2 atlas using per-card phase
    const cellIdx = floor(clamp(phase, float(0), float(0.999)).mul(4.0));
    const colIdx = mod(cellIdx, float(2.0));
    const rowIdx = floor(cellIdx.mul(0.5));
    const localUv = uv();
    const atlasUv = localUv.mul(0.5).add(vec2(colIdx.mul(0.5), rowIdx.mul(0.5)));
    const sprig = texture(getSprigTexture(), atlasUv);
    material.opacityNode = sprig.a;

    // Subtle within-card vertical & radial gradient (+10% brighter at top of sprig, -10% darker at base)
    const cardVertGrad = mix(float(0.90), float(1.10), clamp(localUv.y, float(0), float(1)));
    const cardRadDist = localUv.sub(vec2(0.5, 0.5)).length();
    const cardRadGrad = mix(float(0.97), float(1.03), smoothstep(float(0.08), float(0.46), cardRadDist));
    const cardGrad = cardVertGrad.mul(cardRadGrad);

    // Smooth half-Lambert wrapped sun term + continuous radial core-to-tip AO, grounded in living woodland moss-emerald
    const wrapSun = pow(clamp(dot(lobeNormal, this.sunDirection).mul(0.5).add(0.5), float(0), float(1)), float(1.12));
    const upperCrown = smoothstep(0.08, 0.92, lobeNormal.y);
    const coreDepth = clamp(radialDepth.mul(0.65).add(heightAO.mul(0.35)), float(0), float(1));
    const volumeAO = mix(float(0.36).sub(this.coreDarken), float(1.04), coreDepth);
    const perimeterFactor = smoothstep(float(0.88), float(0.62), shadeBias);

    // Living deep woodland moss-emerald & forest-olive ramp (derived from woods[0] & grass[0], gently warmed toward grass[1])
    const coreShadowCol = this.shadeCol.rgb.mul(mix(vec3(0.48, 0.58, 0.53), vec3(0.58, 0.68, 0.59), tint));
    const shadowCol = mix(this.shadeCol.rgb, this.grassDarkCol.rgb, float(0.28).add(tint.mul(0.14))).mul(vec3(0.84, 0.95, 0.86));
    const midCol = mix(this.shadeCol.rgb, this.grassDarkCol.rgb, float(0.55).add(tint.mul(0.14))).mul(vec3(0.92, 1.06, 0.90));
    const warmOliveTip = this.grassLightCol.rgb.mul(vec3(0.82, 0.95, 0.76));
    const sunlitTopCol = mix(midCol, warmOliveTip, float(0.38).add(tint.mul(0.10)));

    const litWeight = clamp(wrapSun.mul(0.76).add(coreDepth.mul(0.28)).sub(0.04), float(0), float(1));
    const shadeToMid = mix(shadowCol, midCol, smoothstep(0.16, 0.60, litWeight));
    const topMask = smoothstep(0.46, 0.94, litWeight)
      .mul(mix(float(0.38), float(0.96), upperCrown.mul(radialDepth)))
      .mul(mix(float(1.0), float(0.24), perimeterFactor));
    const surfaceCol = mix(shadeToMid, sunlitTopCol, topMask);

    const sunShade = mix(float(0.48), float(1.24), wrapSun);
    const sculptedCol = mix(coreShadowCol, surfaceCol, smoothstep(0.08, 0.72, coreDepth)).mul(volumeAO).mul(sunShade);

    // Crisp leaf-over-leaf tonal variation tuned so adjacent cards blend smoothly without harsh card-to-card faceting
    const leafDetail = mix(vec3(0.72, 0.78, 0.74), vec3(1.11, 1.11, 1.04), sprig.rgb);
    const baseLeafCol = sculptedCol.mul(leafDetail).mul(cardGrad);

    // Perimeter treeline hedges sit deeper and cooler in shadowed forest-woodland green matching oak & spruce canopies
    const deepWoodland = mix(baseLeafCol, this.shadeCol.rgb.mul(vec3(0.78, 0.94, 0.84)), float(0.36)).mul(vec3(0.80, 0.90, 0.85));
    const shadedLeafCol = mix(baseLeafCol, deepWoodland, perimeterFactor).mul(mix(float(1.0), shadeBias, float(0.55)));

    // Optional snow dusting on upward-facing bush tops
    const snowMask = smoothstep(0.32, 0.86, lobeNormal.y).mul(this.snow);
    const weatheredCol = mix(shadedLeafCol, color('#e6edf5'), snowMask);

    // Restrained atmospheric distance haze blended with woodland shade so distant treeline hedges never wash pale beige
    const daylight = clamp(float(1.0).sub(this.dusk.mul(0.90)), float(0.10), float(1.0));
    const camDist = cameraPosition.sub(aCenter.xyz).length();
    const hazeFactor = smoothstep(float(28), float(76), camDist).mul(0.16).mul(mix(float(1.0), float(0.35), this.dusk));
    const hazeCol = mix(this.airCol, this.shadeCol.rgb, float(0.45));
    material.colorNode = mix(weatheredCol, hazeCol, hazeFactor);

    // View/sun-dependent warm backlit subsurface transmission (SSS) + soft emerald shadow bounce, smoothly attenuated at dusk/night
    const viewDir = normalize(cameraPosition.sub(aCenter.xyz));
    const backlit = pow(max(dot(viewDir.negate(), this.sunDirection), float(0)), float(2.2));
    const outerSunlit = smoothstep(0.30, 0.95, radialDepth).mul(smoothstep(0.28, 0.90, wrapSun));
    const grazingCrown = upperCrown.mul(radialDepth).mul(smoothstep(0.24, 0.88, wrapSun));
    const leafTranslucency = mix(float(0.45), float(1.15), sprig.g);
    const shadowBounce = this.shadeCol.rgb.mul(float(0.14).mul(mix(float(1.0), float(0.28), wrapSun)).mul(shadeBias));
    const warmMossSSS = mix(sunlitTopCol, this.grassLightCol.rgb.mul(vec3(1.12, 1.08, 0.74)), float(0.42));
    const sssIntensity = outerSunlit.mul(backlit.mul(0.26)).add(grazingCrown.mul(0.18));
    const sunlitWrap = warmMossSSS
      .mul(sssIntensity.mul(leafTranslucency).mul(shadeBias))
      .mul(mix(float(1.0), float(0.32), perimeterFactor));
    const notSnow = this.snow.mul(0.8).oneMinus();
    const airLift = hazeCol.mul(hazeFactor.mul(0.15));
    material.emissiveNode = shadowBounce.add(sunlitWrap).mul(notSnow).add(airLift).mul(daylight);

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
    const daylight = clamp(float(1.0).sub(this.dusk.mul(0.90)), float(0.10), float(1.0));
    const camDist = cameraPosition.sub(aCenter.xyz).length();
    const hazeFactor = smoothstep(float(28), float(76), camDist).mul(0.16).mul(mix(float(1.0), float(0.35), this.dusk));
    const litBloom = bloom.rgb.mul(aColor).mul(shadeTint).mul(sunShade).mul(ao);
    material.colorNode = mix(litBloom, this.airCol, hazeFactor);
    material.emissiveNode = aColor.mul(0.05).mul(this.snow.mul(0.8).oneMinus()).mul(daylight);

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
    material.opacityNode = disc.a.mul(0.72).mul(this.snow.mul(0.45).oneMinus());

    return material;
  }
}
