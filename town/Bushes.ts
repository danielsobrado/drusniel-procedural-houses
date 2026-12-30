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
    // Back layer: shaded interior depth with clear petiole-to-tip legibility
    grad.addColorStop(0, 'rgb(92, 108, 96)');
    grad.addColorStop(0.55, 'rgb(132, 146, 130)');
    grad.addColorStop(1, 'rgb(168, 184, 162)');
  } else if (layer === 'mid') {
    // Mid layer: crisp per-leaf base-to-tip ramp from shaded petiole to clear mid-tip
    grad.addColorStop(0, 'rgb(110, 125, 114)');
    grad.addColorStop(0.50, 'rgb(176, 192, 170)');
    grad.addColorStop(1, 'rgb(216, 228, 204)');
  } else {
    // Front sunlit layer: crisp base-to-tip gradient rgb(110, 125, 114) -> sunlit tip rgb(242, 250, 228)
    grad.addColorStop(0, 'rgb(110, 125, 114)');
    grad.addColorStop(0.48, 'rgb(200, 216, 192)');
    grad.addColorStop(1, 'rgb(242, 250, 228)');
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp subtle edge contour so overlapping individual leaves separate cleanly
  ctx.strokeStyle =
    layer === 'back'
      ? 'rgba(22, 38, 28, 0.30)'
      : layer === 'mid'
        ? 'rgba(30, 48, 36, 0.24)'
        : 'rgba(42, 62, 46, 0.18)';
  ctx.lineWidth = Math.max(0.85, width * 0.038);
  ctx.stroke();

  // Delicate curved central midrib highlight
  const midCurveX = curve * width * 0.42;
  const tipX = curve * width * 0.36;
  ctx.beginPath();
  ctx.moveTo(0, -length * 0.06);
  ctx.quadraticCurveTo(midCurveX * 0.55, -length * 0.48, tipX * 0.86, -length * 0.88);
  ctx.strokeStyle =
    layer === 'back'
      ? 'rgba(164, 180, 160, 0.18)'
      : layer === 'mid'
        ? 'rgba(222, 236, 210, 0.28)'
        : 'rgba(250, 255, 240, 0.46)';
  ctx.lineWidth = Math.max(0.8, width * 0.045);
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

/** Evaluates a point and upward tangent angle along a quadratic Bezier branchlet stem. */
function sampleBranchletStem(
  t: number,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number
): { readonly x: number; readonly y: number; readonly angle: number } {
  const mt = 1 - t;
  const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
  const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
  const dx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
  const dy = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
  // Leaf local frame points along -Y (angle = 0 is straight up)
  const angle = Math.atan2(dx, -dy);
  return { x, y, angle };
}

/** Draws a sturdy curved dark woody central stem for a pinnate branchlet. */
function drawBranchletStem(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.strokeStyle = 'rgba(54, 66, 50, 0.94)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Draws a crisp, plump pointed-oval botanical leaf (bay laurel / privet / boxwood / rose leaflet). */
function drawOvalLeaf(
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

  // Short sturdy woody petiole anchoring the leaf base firmly to the central branchlet stem
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.lineTo(0, -3);
  ctx.strokeStyle = 'rgba(56, 68, 52, 0.90)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.stroke();

  const tipX = curve * width * 0.28;
  const bendX = curve * width * 0.34;
  const trace = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      width * 0.56 + bendX * 0.28,
      -length * 0.22,
      width * 0.50 + bendX * 0.76,
      -length * 0.68,
      tipX,
      -length
    );
    ctx.bezierCurveTo(
      -width * 0.50 + bendX * 0.76,
      -length * 0.68,
      -width * 0.56 + bendX * 0.28,
      -length * 0.22,
      0,
      0
    );
    ctx.closePath();
  };

  paintLeafPath(ctx, trace, length, width, layer, curve, layer !== 'back');
  ctx.restore();
}

interface PinnateLeafletSpec {
  readonly t: number;
  readonly side: -1 | 0 | 1;
  readonly splay: number;
  readonly length: number;
  readonly width: number;
  readonly layer: LeafLayer;
  readonly curve: number;
}

/** Draws a complete pinnate branchlet with a curved dark woody stem and 8-10 tightly overlapping pointed-oval leaves. */
function drawPinnateBranchlet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  stemCurveEnd: number,
  stemCurveMid: number,
  leaflets: readonly PinnateLeafletSpec[]
): void {
  const x0 = cx;
  const y0 = cy + 94;
  const ctrlX = cx + stemCurveMid;
  const ctrlY = cy + 6;
  const x1 = cx + stemCurveEnd;
  const y1 = cy - 72;

  drawBranchletStem(ctx, x0, y0, ctrlX, ctrlY, x1, y1);

  for (const leaf of leaflets) {
    const pt = sampleBranchletStem(leaf.t, x0, y0, ctrlX, ctrlY, x1, y1);
    const angle = pt.angle + leaf.side * leaf.splay;
    const offsetX = leaf.side * 2.0;
    drawOvalLeaf(ctx, pt.x + offsetX, pt.y, angle, leaf.length, leaf.width, leaf.layer, leaf.curve);
  }
}

/**
 * Procedural 512x512 2x2 botanical pinnate branchlet atlas (4 distinct 256x256 8-10 oval-leaf dense shoots):
 * - (0,0) 9-leaf dense bay laurel shoot (4 tightly overlapping alternating pairs + 1 terminal oval leaf)
 * - (1,0) 10-leaf dense privet / boxwood shoot (4 alternating pairs + central filler + 1 terminal oval leaf)
 * - (0,1) 9-leaf dense rose / bramble shoot (plump alternating pointed-oval leaflets + 1 terminal leaf)
 * - (1,1) 8-leaf dense woodland hazel shoot (3 broad pointed-oval pairs + central crown leaf + 1 terminal leaf)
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
      render(qx + cell * 0.5, qy + cell * 0.5);
      ctx.restore();
    };

    // Quadrant (0, 0): 9-leaf dense bay laurel shoot (4 alternating pairs + 1 terminal plump pointed-oval leaf)
    drawQuadrant(0, 0, (cx, cy) => {
      drawPinnateBranchlet(ctx, cx, cy, -10, -14, [
        { t: 0.14, side: -1, splay: 0.96, length: 74, width: 42, layer: 'back', curve: -0.14 },
        { t: 0.19, side: 1, splay: 0.92, length: 76, width: 42, layer: 'back', curve: 0.14 },
        { t: 0.34, side: -1, splay: 0.82, length: 78, width: 43, layer: 'back', curve: -0.13 },
        { t: 0.40, side: 1, splay: 0.78, length: 78, width: 43, layer: 'mid', curve: 0.13 },
        { t: 0.54, side: -1, splay: 0.68, length: 76, width: 41, layer: 'mid', curve: -0.12 },
        { t: 0.60, side: 1, splay: 0.64, length: 76, width: 41, layer: 'mid', curve: 0.12 },
        { t: 0.72, side: -1, splay: 0.52, length: 68, width: 38, layer: 'front', curve: -0.10 },
        { t: 0.77, side: 1, splay: 0.48, length: 68, width: 38, layer: 'front', curve: 0.10 },
        { t: 0.86, side: 0, splay: 0.0, length: 66, width: 38, layer: 'front', curve: -0.06 }
      ]);
    });

    // Quadrant (1, 0): 10-leaf dense privet / boxwood shoot (4 alternating pairs + central filler + 1 terminal leaf)
    drawQuadrant(cell, 0, (cx, cy) => {
      drawPinnateBranchlet(ctx, cx, cy, 12, 10, [
        { t: 0.12, side: -1, splay: 0.98, length: 66, width: 36, layer: 'back', curve: -0.12 },
        { t: 0.17, side: 1, splay: 0.95, length: 66, width: 36, layer: 'back', curve: 0.12 },
        { t: 0.30, side: -1, splay: 0.84, length: 70, width: 37, layer: 'back', curve: -0.14 },
        { t: 0.36, side: 1, splay: 0.82, length: 70, width: 37, layer: 'mid', curve: 0.14 },
        { t: 0.49, side: -1, splay: 0.72, length: 70, width: 36, layer: 'mid', curve: -0.12 },
        { t: 0.55, side: 1, splay: 0.68, length: 70, width: 36, layer: 'mid', curve: 0.12 },
        { t: 0.67, side: -1, splay: 0.56, length: 66, width: 35, layer: 'front', curve: -0.10 },
        { t: 0.73, side: 1, splay: 0.52, length: 66, width: 35, layer: 'front', curve: 0.10 },
        { t: 0.60, side: 0, splay: 0.12, length: 62, width: 34, layer: 'front', curve: -0.06 },
        { t: 0.86, side: 0, splay: 0.0, length: 62, width: 34, layer: 'front', curve: 0.08 }
      ]);
    });

    // Quadrant (0, 1): 9-leaf dense rose / bramble shoot (plump alternating pointed-oval leaflets + terminal leaf)
    drawQuadrant(0, cell, (cx, cy) => {
      drawPinnateBranchlet(ctx, cx, cy, 10, 16, [
        { t: 0.14, side: -1, splay: 0.96, length: 72, width: 42, layer: 'back', curve: -0.14 },
        { t: 0.21, side: 1, splay: 0.90, length: 74, width: 42, layer: 'back', curve: 0.14 },
        { t: 0.35, side: -1, splay: 0.80, length: 76, width: 42, layer: 'back', curve: -0.12 },
        { t: 0.43, side: 1, splay: 0.75, length: 74, width: 41, layer: 'mid', curve: 0.12 },
        { t: 0.55, side: -1, splay: 0.64, length: 72, width: 40, layer: 'mid', curve: -0.12 },
        { t: 0.63, side: 1, splay: 0.60, length: 70, width: 39, layer: 'mid', curve: 0.10 },
        { t: 0.73, side: -1, splay: 0.48, length: 66, width: 37, layer: 'front', curve: -0.10 },
        { t: 0.78, side: 1, splay: 0.44, length: 64, width: 37, layer: 'front', curve: 0.10 },
        { t: 0.87, side: 0, splay: 0.0, length: 64, width: 38, layer: 'front', curve: 0.06 }
      ]);
    });

    // Quadrant (1, 1): 8-leaf dense woodland hazel shoot (3 broad pointed-oval pairs + central crown + terminal leaf)
    drawQuadrant(cell, cell, (cx, cy) => {
      drawPinnateBranchlet(ctx, cx, cy, -8, 12, [
        { t: 0.15, side: -1, splay: 0.94, length: 74, width: 48, layer: 'back', curve: -0.12 },
        { t: 0.22, side: 1, splay: 0.90, length: 74, width: 48, layer: 'back', curve: 0.12 },
        { t: 0.38, side: -1, splay: 0.78, length: 76, width: 48, layer: 'back', curve: -0.11 },
        { t: 0.45, side: 1, splay: 0.74, length: 76, width: 48, layer: 'mid', curve: 0.11 },
        { t: 0.60, side: -1, splay: 0.60, length: 72, width: 45, layer: 'mid', curve: -0.10 },
        { t: 0.67, side: 1, splay: 0.56, length: 72, width: 45, layer: 'front', curve: 0.10 },
        { t: 0.54, side: 0, splay: -0.10, length: 66, width: 44, layer: 'front', curve: 0.08 },
        { t: 0.85, side: 0, splay: 0.0, length: 66, width: 44, layer: 'front', curve: -0.06 }
      ]);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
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
  tex.anisotropy = 4;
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

/** Unit icosahedron as InstancedBufferGeometry for invisible shadow-casting bush cores. */
function createUnitIcosahedron(): THREE.InstancedBufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const geom = new THREE.InstancedBufferGeometry();
  if (ico.getIndex()) geom.setIndex(ico.getIndex());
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
    const puffCount = preferCorner ? 4 + (random() < 0.45 ? 1 : 0) : 3 + (random() < 0.65 ? 1 : 0);
    const baseTint = random();
    const basePhase = random();
    const hasBlooms = random() < profile.bloomChance;
    const vineProb = preferCorner ? profile.vineChanceCorner : profile.vineChanceWall;
    const [nx, nz, gLen] = wallGradient(away, x, z);
    const tx = -nz;
    const tz = nx;
    // Reject thin porch posts and sharp isolated corners: only grow vines on continuous masonry/timber walls
    const continuousWall =
      gLen >= 0.35 &&
      Math.abs(away(x + tx * 0.45, z + tz * 0.45) - wallDist) < 0.18 &&
      Math.abs(away(x - tx * 0.45, z - tz * 0.45) - wallDist) < 0.18;
    const growVines = wallDist < 0.38 && continuousWall && canClimbWall(x, z) && random() < vineProb;

    for (let p = 0; p < puffCount; p += 1) {
      let lx = x;
      let lz = z;
      if (p > 0) {
        // Fan flanking cushions (p=1..2) and wider low bridging cushions (p=3..4) along the wall tangent
        const side = p % 2 === 1 ? 1 : -1;
        const along =
          p >= 3
            ? (1.02 + random() * 0.62) * side
            : (0.50 + random() * 0.46) * side;
        const out = p >= 3 ? (random() - 0.35) * 0.28 : (random() - 0.22) * 0.36;
        lx = x + tx * along + nx * out;
        lz = z + tz * along + nz * out;
        const subWall = away(lx, lz);
        if (subWall < 0.12 || (subWall > 0.78 && toStreet(lx, lz) < 2.05)) continue;
        // Never let flanking puffs spill in front of the central arched doorway
        if (Math.hypot(lx, lz) < plan.plaza - 0.8 && Math.abs(lx) < 2.1 && Math.abs(lz) > 0.4) continue;
      }

      // Pair a taller sculpted anchor shrub with flanking cushions and low bridging greenery along the masonry base
      const rawRadius =
        p === 0
          ? preferCorner
            ? 0.88 + random() * 0.38
            : 0.78 + random() * 0.36
          : p >= 3
            ? 0.56 + random() * 0.32
            : 0.54 + random() * 0.34;
      const rawHeight =
        p === 0
          ? preferCorner
            ? 1.25 + random() * 0.45
            : 1.08 + random() * 0.48
          : p >= 3
            ? 0.36 + random() * 0.24
            : 0.48 + random() * 0.30;
      const radius = Math.min(1.56, Math.max(0.42, rawRadius * profile.radiusScale));
      const height = Math.min(2.2, Math.max(0.32, rawHeight * profile.heightScale));
      const groundY = land.at(lx, lz);

      lobes.push({
        x: lx,
        y: groundY + height * 0.42,
        z: lz,
        rx: radius * (0.94 + random() * 0.18),
        ry: height * 0.54,
        rz: radius * (0.94 + random() * 0.18),
        tint: Math.min(1, Math.max(0, baseTint + (random() - 0.5) * 0.22)),
        shadeBias: 1.0,
        phase: (basePhase + random() * 0.18) % 1,
        cards: Math.round(135 + radius * 90),
        cardScale: [0.16, 0.24],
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
    skipPoint: (x: number, z: number) => boolean,
    minWallStreetDist = 1.45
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
        if (wallDist > 0.72 ? streetDist < 2.05 : streetDist < minWallStreetDist) continue;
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
  const plazaCandidates = collectWallCandidates(
    0,
    0,
    plazaScan,
    0.56,
    (x, z) => {
      if (Math.hypot(x, z) >= plan.plaza - 0.8) return true;
      // Keep the arched central doorway welcoming and clear while allowing lush bushes to frame both sides
      return Math.abs(x) < 2.1 && Math.abs(z) > 0.4;
    },
    0.45
  );
  const plazaTarget = Math.max(12, Math.round(20 * greenery));
  let plazaPlaced = 0;

  // Guarantee lush sculpted foundation bushes at all 4 stone corners of the central market hall (front-left, front-right, back-left, back-right)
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
    if (best && placeCluster(best.x, best.z, best.wallDist, 1.2, true)) {
      plazaPlaced += 1;
    }
  }

  // Guarantee lush multi-lobe foundation bushes flanking BOTH the front-left (x < -2.35, z > 0.4)
  // and front-right (x > 2.35, z > 0.4) stone piers under the arched windows while keeping |x| < 2.1 clear
  for (const sx of [-1, 1] as const) {
    let bestPier: WallCandidate | null = null;
    let bestPierScore = -Infinity;
    for (const cand of plazaCandidates) {
      if (cand.x * sx <= 2.35 || cand.z <= 0.4) continue;
      if (cand.wallDist < 0.16 || cand.wallDist > 0.65) continue;
      const [, nz, gLen] = wallGradient(away, cand.x, cand.z);
      if (gLen < 0.25 || nz < 0.45) continue;
      // Prefer the stone pier/window base just outside the doorway clearance (|x| ~ 2.4..5.2)
      const score = -Math.abs(cand.x * sx - 3.6) * 0.6 + nz * 1.4 - cand.wallDist * 0.5;
      if (score > bestPierScore) {
        bestPierScore = score;
        bestPier = cand;
      }
    }
    if (bestPier && placeCluster(bestPier.x, bestPier.z, bestPier.wallDist, 1.25, false)) {
      plazaPlaced += 1;
    }
  }

  for (const cand of plazaCandidates) {
    if (plazaPlaced >= plazaTarget) break;
    if (placeCluster(cand.x, cand.z, cand.wallDist, 1.45, cand.cornerScore > 0.14)) {
      plazaPlaced += 1;
    }
  }

  // 2. Every village house (including foreground flanking cottages, smithy awnings, and side walls)
  const perHouseTarget = Math.max(4, Math.round(7.0 * greenery));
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
      if (placeCluster(cand.x, cand.z, cand.wallDist, 1.42, cand.cornerScore > 0.14)) {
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
        cards: Math.round(28 + radius * 5),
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

  private leafMesh: THREE.Mesh | null = null;
  private vineMesh: THREE.Mesh | null = null;
  private blossomMesh: THREE.Mesh | null = null;
  private shadowMesh: THREE.Mesh | null = null;
  private shadowCasterMesh: THREE.Mesh | null = null;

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

    const shadowData = new Float32Array(lobes.length * 4);
    const shadowCasterPositions: number[] = [];
    const shadowCasterScales: number[] = [];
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
        if (gLen < 0.35) break;

        // Project tightly onto ~10cm off the wall surface so vines hug masonry & timber
        const wallDist = order.away(vx, vz);
        if (wallDist > 0.45) break;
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

        // Re-snap after tangential step so corners stay snug and never float off thin posts
        const snappedDist = order.away(vx, vz);
        if (snappedDist < 0.02 || snappedDist > 0.35) break;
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

      // Crisp dark ground contact occlusion disc tucked tightly beneath each lobe
      const shadowScale = Math.max(lobe.rx, lobe.rz) * 2.7;
      shadowData.set([lobe.x, groundY + 0.022, lobe.z, shadowScale], li * 4);

      // Invisible interior shadow-casting core for foundation bushes (casts real directional shadows onto grass & walls)
      if (lobe.shadeBias >= 0.9) {
        shadowCasterPositions.push(lobe.x, lobe.y, lobe.z);
        shadowCasterScales.push(lobe.rx * 0.62, lobe.ry * 0.62, lobe.rz * 0.62);
      }

      // 2-tier layered organic leaf volume: ~35% shaded inner leaf core + ~65% outer sculpted canopy shell
      const innerCount = Math.round(lobe.cards * 0.35);
      const outerCount = Math.max(1, lobe.cards - innerCount);
      const [minS, maxS] = lobe.cardScale;

      for (let i = 0; i < lobe.cards; i += 1) {
        const isInnerCore = i < innerCount;
        const tierIdx = isInnerCore ? i : i - innerCount;
        const tierTotal = isInnerCore ? Math.max(1, innerCount) : outerCount;

        // Stratified spherical direction over the bush dome (slightly below equator up to zenith)
        const u = (tierIdx + 0.5) / tierTotal;
        const nyRaw = (isInnerCore ? -0.24 + u * 1.18 : -0.26 + u * 1.24) + (random() - 0.5) * 0.14;
        const ny = Math.max(-0.32, Math.min(0.99, nyRaw));
        const ring = Math.sqrt(Math.max(0, 1 - ny * ny));
        const phaseOffset = isInnerCore ? lobe.phase : lobe.phase + 0.37;
        const theta = tierIdx * goldenAngle + phaseOffset * 6.283 + (random() - 0.5) * 0.42;
        const nx = Math.cos(theta) * ring;
        const nz = Math.sin(theta) * ring;

        const rFrac = isInnerCore
          ? 0.26 + 0.28 * Math.pow(random(), 0.65)
          : 0.54 + 0.40 * Math.pow(random(), 0.52);
        const px = lobe.x + nx * lobe.rx * rFrac;
        const py = Math.max(groundY + 0.06, lobe.y + ny * lobe.ry * rFrac);
        const pz = lobe.z + nz * lobe.rz * rFrac;

        // Smooth outward canopy-level dome normal blended with subtle per-card organic variation on the outer shell
        const jitter = isInnerCore ? 0.05 : 0.16;
        const jx = nx + (random() - 0.5) * jitter;
        const jy = ny + (isInnerCore ? 0.20 : 0.24) + (random() - 0.5) * jitter;
        const jz = nz + (random() - 0.5) * jitter;
        const nLen = Math.hypot(jx, jy, jz) || 1;
        const lnx = jx / nLen;
        const lny = jy / nLen;
        const lnz = jz / nLen;

        const coreBoost = isInnerCore ? 1.12 : 1.0;
        const scale = (minS + random() * (maxS - minS)) * coreBoost * (0.94 + random() * 0.18);
        const roll = random() * Math.PI * 2;

        // Smooth continuous vertical & radial depth ramp so bottom-30% cards receive deep ground contact AO
        const verticalAO = Math.max(0, Math.min(1, (ny + 0.34) / 1.34));
        const radialDepth = Math.max(0, Math.min(1.0, (rFrac - 0.26) / 0.68));
        const heightAO = Math.max(0.02, Math.min(1.0, verticalAO));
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
            const rFrac = 0.88 + random() * 0.07;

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

    // 1b. Invisible interior shadow-casting cores for foundation bushes (renders in shadow pass ONLY)
    const shadowCasterCount = shadowCasterPositions.length / 3;
    if (shadowCasterCount > 0) {
      const casterGeom = createUnitIcosahedron();
      casterGeom.setAttribute('aCorePos', new THREE.InstancedBufferAttribute(new Float32Array(shadowCasterPositions), 3));
      casterGeom.setAttribute('aCoreScale', new THREE.InstancedBufferAttribute(new Float32Array(shadowCasterScales), 3));
      casterGeom.instanceCount = shadowCasterCount;
      this.shadowCasterMesh = new THREE.Mesh(casterGeom, this.createShadowCasterMaterial());
      this.shadowCasterMesh.name = 'bush-shadow-casters';
      this.shadowCasterMesh.castShadow = true;
      this.shadowCasterMesh.receiveShadow = false;
      this.shadowCasterMesh.frustumCulled = false;
      this.object.add(this.shadowCasterMesh);
    }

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
    for (const mesh of [this.leafMesh, this.vineMesh, this.blossomMesh, this.shadowMesh, this.shadowCasterMesh]) {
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
    this.shadowCasterMesh = null;
  }

  private createLeafMaterial(): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      alphaTest: 0.30,
      alphaToCoverage: true,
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
    const along = aCenter.x.mul(0.94).add(aCenter.z.mul(0.34));
    const gust = sin(along.mul(0.24).sub(this.time.mul(1.45))).mul(0.5).add(0.5);
    // Keep per-card phase flutter subtle so overlapping cards sway cohesively without Z-popping through each other.
    const flutter = sin(this.time.mul(1.7).add(phase.mul(6.283))).mul(0.006);
    const swayMask = heightAO.mul(radialDepth);
    const sway = gust.mul(0.046).add(flutter).mul(swayMask);
    const billboardOffset = cameraWorldMatrix.mul(vec4(rx, ry, 0, 0)).xyz.mul(aCenter.w);
    material.positionNode = aCenter.xyz
      .add(vec3(sway.mul(0.94), flutter.mul(0.35).mul(swayMask), sway.mul(0.34)))
      .add(billboardOffset);

    // Feed a softly upward-biased dome normal into Three.js PBR so hard Lambertian max(0, dot(N, L))
    // never clips to zero at the bush equator; our custom half-Lambert wrapSun + core AO sculpts the 3D volume smoothly
    const lobeNormal = normalize(aNormal.xyz);
    const softNormal = normalize(mix(lobeNormal, vec3(0, 1, 0), float(0.68)));
    material.normalNode = transformNormalToView(softNormal).normalize();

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

    // Smooth half-Lambert wrapped sun term + deep bottom-30% ground contact trough + continuous core-to-tip cavity AO
    const wrapSun = pow(clamp(dot(lobeNormal, this.sunDirection).mul(0.5).add(0.5), float(0), float(1)), float(1.45));
    const upperCrown = smoothstep(0.08, 0.92, lobeNormal.y);
    const coreDepth = clamp(radialDepth.mul(0.65).add(heightAO.mul(0.35)), float(0), float(1));
    const groundContactAO = mix(float(0.18), float(1.0), smoothstep(float(0.02), float(0.40), heightAO));
    const volumeAO = mix(float(0.22).sub(this.coreDarken), float(1.06), coreDepth).mul(groundContactAO);
    const perimeterFactor = smoothstep(float(0.88), float(0.62), shadeBias);

    // Living deep woodland moss-emerald & forest-olive ramp (derived from woods[0] & grass[0], gently warmed toward grass[1])
    const coreShadowCol = this.shadeCol.rgb.mul(mix(vec3(0.58, 0.72, 0.63), vec3(0.66, 0.80, 0.68), tint));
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

    const sunShade = mix(float(0.42), float(1.26), wrapSun);
    const sculptedCol = mix(coreShadowCol, surfaceCol, smoothstep(0.04, 0.72, coreDepth)).mul(volumeAO).mul(sunShade);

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

    // View/sun-dependent warm backlit & grazing-rim subsurface transmission (SSS) + restrained shadow bounce, zero in deep core, damped at dusk
    const viewDir = normalize(cameraPosition.sub(aCenter.xyz));
    const outerShellMask = smoothstep(0.34, 0.94, radialDepth);
    const backlit = pow(max(dot(viewDir.negate(), this.sunDirection), float(0)), float(2.0));
    const rimGrazing = pow(clamp(float(1.0).sub(max(dot(lobeNormal, viewDir), float(0))), float(0), float(1)), float(1.85));
    const outerSunlit = outerShellMask.mul(smoothstep(0.22, 0.86, wrapSun));
    const grazingCrown = upperCrown.mul(outerShellMask).mul(smoothstep(0.22, 0.86, wrapSun));
    const leafTranslucency = mix(float(0.42), float(1.20), sprig.g);
    const shadowBounce = this.shadeCol.rgb
      .mul(vec3(0.86, 1.08, 0.92))
      .mul(float(0.12).mul(mix(float(1.0), float(0.26), wrapSun)).mul(shadeBias).mul(mix(float(0.22), float(1.0), groundContactAO)));
    const warmMossSSS = mix(sunlitTopCol, this.grassLightCol.rgb.mul(vec3(1.14, 1.10, 0.72)), float(0.48));
    const sssGate = radialDepth.mul(wrapSun).mul(groundContactAO);
    const sssIntensity = clamp(
      outerSunlit.mul(backlit.mul(0.34).add(rimGrazing.mul(0.20))).add(grazingCrown.mul(0.22)),
      float(0),
      float(0.34)
    ).mul(sssGate);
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
      alphaToCoverage: true,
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
    const along = aCenter.x.mul(0.94).add(aCenter.z.mul(0.34));
    const gust = sin(along.mul(0.24).sub(this.time.mul(1.55))).mul(0.5).add(0.5);
    const flutter = sin(this.time.mul(3.1).add(phase.mul(6.283))).mul(0.024);
    const sway = gust.mul(0.048).add(flutter).mul(heightAO);
    const snowShrink = smoothstep(0.45, 0.08, this.snow);
    const billboardOffset = cameraWorldMatrix.mul(vec4(rx, ry, 0, 0)).xyz.mul(aCenter.w).mul(snowShrink);
    material.positionNode = aCenter.xyz
      .add(vec3(sway.mul(0.94), flutter.mul(0.35).mul(heightAO), sway.mul(0.34)))
      .add(billboardOffset);

    const lobeNormal = normalize(aNormal.xyz);
    const softNormal = normalize(mix(lobeNormal, vec3(0, 1, 0), float(0.68)));
    material.normalNode = transformNormalToView(softNormal).normalize();

    // Smooth half-Lambert spherical shading matching parent bush lobe without PBR equator cliff
    const wrapSun = pow(clamp(dot(lobeNormal, this.sunDirection).mul(0.5).add(0.5), float(0), float(1)), float(1.45));
    const sunShade = mix(float(0.58), float(1.06), wrapSun);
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
    material.opacityNode = disc.a.mul(0.84).mul(this.snow.mul(0.45).oneMinus());

    return material;
  }

  private createShadowCasterMaterial(): THREE.MeshBasicNodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial({
      colorWrite: false,
      depthWrite: false
    });

    const aCorePos = attribute<'vec3'>('aCorePos', 'vec3');
    const aCoreScale = attribute<'vec3'>('aCoreScale', 'vec3');
    material.positionNode = positionGeometry.mul(aCoreScale).add(aCorePos);

    return material;
  }
}
