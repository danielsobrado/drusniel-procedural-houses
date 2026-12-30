import * as THREE from 'three/webgpu';
import {
  abs, cameraPosition, clamp, cross, dot, float, floor, fract, max, min, mix,
  normalWorld, normalize, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3,
} from 'three/tsl';

const ATLAS_SIZE = 512;
const THEME_SIZE = 256;
const FACE_SIZE = 128;
const FACE_PAD = 2;
const ROOM_DEPTH = 1.35;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Analytic ray-box intersection against a unit-width, unit-height room box
 * spanning x ∈ [-0.5, 0.5], y ∈ [-0.5, 0.5], z ∈ [-depth, 0].
 * Window glass lies on z = 0 and rays enter with dir.z < 0.
 *
 * @param {{ x: number, y: number, z?: number }} origin
 * @param {{ x: number, y: number, z: number }} dir
 * @param {number} [depth=1]
 * @returns {{ face: 'back' | 'left' | 'right' | 'ceiling' | 'floor', u: number, v: number, t: number }}
 */
export function intersectRoomBox(origin, dir, depth = 1) {
  const ox = origin.x;
  const oy = origin.y;
  const oz = origin.z ?? 0;
  const dx = dir.x;
  const dy = dir.y;
  const dz = Math.min(dir.z, -1e-6);
  const d = Math.max(depth, 1e-4);

  const tx = Math.abs(dx) < 1e-8 ? Infinity : ((dx > 0 ? 0.5 : -0.5) - ox) / dx;
  const ty = Math.abs(dy) < 1e-8 ? Infinity : ((dy > 0 ? 0.5 : -0.5) - oy) / dy;
  const tz = (-d - oz) / dz;

  const t = Math.min(tx, ty, tz);
  const hx = ox + dx * t;
  const hy = oy + dy * t;
  const hz = oz + dz * t;

  if (tz <= tx && tz <= ty) {
    return { face: 'back', u: clamp01(hx + 0.5), v: clamp01(hy + 0.5), t };
  }
  if (tx <= ty) {
    return {
      face: dx > 0 ? 'right' : 'left',
      u: clamp01(-hz / d),
      v: clamp01(hy + 0.5),
      t,
    };
  }
  return {
    face: dy > 0 ? 'ceiling' : 'floor',
    u: clamp01(hx + 0.5),
    v: clamp01(-hz / d),
    t,
  };
}

/** Deterministic PRNG for procedural room atlas details. */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function radialGlow(ctx, cx, cy, r0, r1, inner, mid, outer = 'rgba(0,0,0,0)') {
  const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  g.addColorStop(0, inner);
  if (mid) g.addColorStop(0.45, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
}

function drawPlaster(ctx, topCol, botCol, seed) {
  const g = ctx.createLinearGradient(0, 0, 0, FACE_SIZE);
  g.addColorStop(0, topCol);
  g.addColorStop(1, botCol);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);

  const rand = makeRng(seed);
  for (let i = 0; i < 42; i += 1) {
    const x = rand() * FACE_SIZE;
    const y = rand() * FACE_SIZE;
    const r = 4 + rand() * 14;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,232,190,0.05)' : 'rgba(24,16,10,0.07)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWainscot(ctx, yTop, darkCol, trimCol) {
  ctx.fillStyle = darkCol;
  ctx.fillRect(0, yTop, FACE_SIZE, FACE_SIZE - yTop);
  ctx.fillStyle = trimCol;
  ctx.fillRect(0, yTop, FACE_SIZE, 3);
  ctx.fillStyle = 'rgba(12,8,5,0.45)';
  for (let x = 14; x < FACE_SIZE; x += 16) {
    ctx.fillRect(x, yTop + 3, 2, FACE_SIZE - yTop - 3);
  }
}

function drawSideWall(ctx, { plasterTop, plasterBot, wood, wainscot, glowY, glowCol, seed, shelf = false, arch = false }) {
  drawPlaster(ctx, plasterTop, plasterBot, seed);
  if (arch) {
    ctx.strokeStyle = '#4e463e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 58, 42, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#3c352f';
    ctx.fillRect(18, 56, 9, 72);
    ctx.fillRect(101, 56, 9, 72);
  }
  drawWainscot(ctx, 84, wainscot, wood);
  // Timber posts & top plate
  ctx.fillStyle = wood;
  ctx.fillRect(0, 0, FACE_SIZE, 9);
  ctx.fillRect(4, 0, 8, FACE_SIZE);
  ctx.fillRect(116, 0, 8, FACE_SIZE);
  ctx.fillRect(59, 0, 7, 86);
  if (shelf) {
    ctx.fillStyle = '#2c1c12';
    ctx.fillRect(18, 52, 92, 5);
    ctx.fillStyle = '#1b110b';
    ctx.fillRect(28, 39, 7, 13);
    ctx.fillRect(39, 42, 6, 10);
    ctx.fillRect(76, 37, 8, 15);
    ctx.fillRect(88, 41, 6, 11);
  }
  radialGlow(ctx, 116, glowY, 4, 96, glowCol, 'rgba(255,155,64,0.16)');
}

function drawCeiling(ctx, { plaster, beam, glowCol, vault = false }) {
  ctx.fillStyle = plaster;
  ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  radialGlow(ctx, 64, 72, 6, 78, glowCol, 'rgba(255,170,84,0.16)');
  ctx.fillStyle = beam;
  for (let y = 12; y < FACE_SIZE; y += 26) {
    ctx.fillRect(0, y, FACE_SIZE, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y + 8, FACE_SIZE, 2);
    ctx.fillStyle = beam;
  }
  ctx.fillRect(58, 0, 12, FACE_SIZE);
  if (vault) {
    ctx.strokeStyle = beam;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(4, 4);
    ctx.lineTo(124, 124);
    ctx.moveTo(124, 4);
    ctx.lineTo(4, 124);
    ctx.stroke();
  }
}

function drawFloor(ctx, { plankA, plankB, seam, rugCol = null, stones = false, glowCol }) {
  if (stones) {
    ctx.fillStyle = plankA;
    ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
    for (let row = 0; row < 6; row += 1) {
      const y = row * 22;
      const off = (row % 2) * 14;
      for (let col = -1; col < 5; col += 1) {
        const x = col * 28 + off;
        ctx.fillStyle = (row + col) % 2 === 0 ? plankA : plankB;
        ctx.fillRect(x + 1, y + 1, 26, 20);
        ctx.strokeStyle = seam;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 1, y + 1, 26, 20);
      }
    }
  } else {
    for (let i = 0; i < 8; i += 1) {
      const y = i * 16;
      ctx.fillStyle = i % 2 === 0 ? plankA : plankB;
      ctx.fillRect(0, y, FACE_SIZE, 16);
      ctx.fillStyle = seam;
      ctx.fillRect(0, y + 14, FACE_SIZE, 2);
      ctx.fillRect(((i * 37) % 88) + 18, y, 2, 16);
    }
  }
  if (rugCol) {
    ctx.fillStyle = rugCol;
    ctx.fillRect(24, 28, 80, 72);
    ctx.strokeStyle = 'rgba(215,170,96,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 32, 72, 64);
  }
  radialGlow(ctx, 64, 96, 6, 76, glowCol, 'rgba(255,148,58,0.14)');
}

function drawThemeHearth(ctx, withFace) {
  // Back wall: tallow plaster, stone fireplace hearth with glowing embers, shelf with bottles/flagons
  withFace(0, 0, 0, 0, '#4f3a27', () => {
    drawPlaster(ctx, '#6b533a', '#4a3523', 101);
    // Overhead oak beam & side posts
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(0, 0, FACE_SIZE, 12);
    ctx.fillRect(4, 0, 9, FACE_SIZE);
    ctx.fillRect(115, 0, 9, FACE_SIZE);
    // Chimney breast
    ctx.fillStyle = '#534941';
    ctx.fillRect(34, 12, 60, 116);
    ctx.fillStyle = '#403832';
    ctx.fillRect(38, 16, 52, 46);
    // Mantel timber shelf + bottles/flagons
    ctx.fillStyle = '#2c1b10';
    ctx.fillRect(26, 62, 76, 7);
    ctx.fillStyle = '#1f140d';
    ctx.fillRect(35, 48, 7, 14);
    ctx.fillRect(45, 51, 5, 11);
    ctx.fillRect(80, 47, 8, 15);
    ctx.fillRect(91, 52, 5, 10);
    // Arched stone firebox
    ctx.fillStyle = '#1a110b';
    ctx.beginPath();
    ctx.moveTo(44, 126);
    ctx.lineTo(44, 92);
    ctx.arc(64, 92, 20, Math.PI, 0);
    ctx.lineTo(84, 126);
    ctx.closePath();
    ctx.fill();
    // Glowing amber hearth embers & flame
    radialGlow(ctx, 64, 108, 2, 52, 'rgba(255,214,118,0.95)', 'rgba(255,126,34,0.45)');
    ctx.fillStyle = '#ffcf6e';
    ctx.beginPath();
    ctx.ellipse(64, 112, 13, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff2c2';
    ctx.beginPath();
    ctx.ellipse(64, 109, 6, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  withFace(0, 0, 1, 0, '#463322', () => {
    drawSideWall(ctx, {
      plasterTop: '#644c35',
      plasterBot: '#463322',
      wood: '#2a1a10',
      wainscot: '#332014',
      glowY: 94,
      glowCol: 'rgba(255,172,72,0.48)',
      seed: 102,
      shelf: true,
    });
  });

  withFace(0, 0, 0, 1, '#3b291b', () => {
    drawCeiling(ctx, {
      plaster: '#56412d',
      beam: '#26170e',
      glowCol: 'rgba(255,168,78,0.34)',
    });
  });

  withFace(0, 0, 1, 1, '#3d2819', () => {
    drawFloor(ctx, {
      plankA: '#4c321f',
      plankB: '#412a1a',
      seam: '#24160d',
      rugCol: '#594f47',
      glowCol: 'rgba(255,162,64,0.42)',
    });
  });
}

function drawThemeParlour(ctx, withFace) {
  // Back wall: timber-framed plaster, hanging tapestry/herbs, wooden dresser, candlelit nook
  withFace(1, 0, 0, 0, '#54412d', () => {
    drawPlaster(ctx, '#735c42', '#523e2a', 201);
    // Half-timber framing
    ctx.fillStyle = '#2d1d12';
    ctx.fillRect(0, 0, FACE_SIZE, 10);
    ctx.fillRect(4, 0, 8, FACE_SIZE);
    ctx.fillRect(116, 0, 8, FACE_SIZE);
    ctx.fillRect(0, 44, FACE_SIZE, 6);
    // Hanging tapestry
    ctx.fillStyle = '#6b2a22';
    ctx.fillRect(20, 22, 34, 48);
    ctx.strokeStyle = '#c4964c';
    ctx.lineWidth = 2;
    ctx.strokeRect(23, 25, 28, 42);
    // Hanging dried herb bundles
    ctx.fillStyle = '#2b3320';
    for (let x = 76; x <= 104; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x - 4, 28);
      ctx.lineTo(x + 4, 28);
      ctx.closePath();
      ctx.fill();
    }
    // Wooden dresser silhouette
    ctx.fillStyle = '#2b1b11';
    ctx.fillRect(18, 84, 92, 42);
    ctx.fillStyle = '#3b2517';
    ctx.fillRect(24, 90, 36, 12);
    ctx.fillRect(68, 90, 36, 12);
    // Warm candlelit nook on dresser
    radialGlow(ctx, 84, 72, 2, 48, 'rgba(255,224,142,0.88)', 'rgba(255,152,58,0.34)');
    ctx.fillStyle = '#e8d7b2';
    ctx.fillRect(82, 72, 4, 12);
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.ellipse(84, 69, 3, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  withFace(1, 0, 1, 0, '#4c3a28', () => {
    drawSideWall(ctx, {
      plasterTop: '#6c563d',
      plasterBot: '#4c3a28',
      wood: '#2e1e13',
      wainscot: '#382417',
      glowY: 74,
      glowCol: 'rgba(255,190,104,0.38)',
      seed: 202,
      shelf: false,
    });
  });

  withFace(1, 0, 0, 1, '#443322', () => {
    drawCeiling(ctx, {
      plaster: '#624d37',
      beam: '#2c1c12',
      glowCol: 'rgba(255,186,102,0.28)',
    });
  });

  withFace(1, 0, 1, 1, '#442d1d', () => {
    drawFloor(ctx, {
      plankA: '#543824',
      plankB: '#472f1d',
      seam: '#27170e',
      rugCol: '#692d25',
      glowCol: 'rgba(255,176,88,0.28)',
    });
  });
}

function drawThemeStudy(ctx, withFace) {
  // Back wall: shelves of books/tools, dark timber framing, lantern glow, sturdy wooden bench
  withFace(0, 1, 0, 0, '#3e2f21', () => {
    drawPlaster(ctx, '#5a4632', '#3d2d1f', 301);
    ctx.fillStyle = '#24160d';
    ctx.fillRect(0, 0, FACE_SIZE, 10);
    ctx.fillRect(4, 0, 8, FACE_SIZE);
    ctx.fillRect(116, 0, 8, FACE_SIZE);
    // Bookshelves & colorful dull leather spines
    const spineCols = ['#5c2820', '#2e3e2c', '#4b3824', '#333b4a', '#6d4c27'];
    const rand = makeRng(303);
    for (const sy of [34, 58, 80]) {
      ctx.fillStyle = '#26170e';
      ctx.fillRect(14, sy, 100, 5);
      let bx = 18;
      while (bx < 106) {
        const bw = 4 + Math.floor(rand() * 5);
        const bh = 12 + Math.floor(rand() * 8);
        if (rand() > 0.16) {
          ctx.fillStyle = spineCols[Math.floor(rand() * spineCols.length)];
          ctx.fillRect(bx, sy - bh, bw, bh);
        }
        bx += bw + 1;
      }
    }
    // Sturdy workbench silhouette
    ctx.fillStyle = '#24160d';
    ctx.fillRect(14, 96, 100, 8);
    ctx.fillRect(22, 104, 8, 22);
    ctx.fillRect(98, 104, 8, 22);
    // Hanging brass lantern & warm pool
    radialGlow(ctx, 64, 52, 2, 54, 'rgba(255,212,120,0.88)', 'rgba(255,146,52,0.34)');
    ctx.fillStyle = '#1e1510';
    ctx.fillRect(63, 10, 2, 34);
    ctx.fillRect(59, 44, 10, 14);
    ctx.fillStyle = '#ffdf8e';
    ctx.fillRect(61, 47, 6, 8);
  });

  withFace(0, 1, 1, 0, '#3a2b1e', () => {
    drawSideWall(ctx, {
      plasterTop: '#564330',
      plasterBot: '#3a2b1e',
      wood: '#24160d',
      wainscot: '#2d1c11',
      glowY: 60,
      glowCol: 'rgba(255,180,82,0.38)',
      seed: 302,
      shelf: true,
    });
  });

  withFace(0, 1, 0, 1, '#332418', () => {
    drawCeiling(ctx, {
      plaster: '#4b3a29',
      beam: '#20130b',
      glowCol: 'rgba(255,176,86,0.26)',
    });
  });

  withFace(0, 1, 1, 1, '#362417', () => {
    drawFloor(ctx, {
      plankA: '#452e1d',
      plankB: '#3a2618',
      seam: '#1f130b',
      glowCol: 'rgba(255,164,72,0.26)',
    });
  });
}

function drawThemeHall(ctx, withFace) {
  // Back wall: stone arches, dark oak wainscoting, warm chandelier/sconce glow, timber vaulting
  withFace(1, 1, 0, 0, '#443c35', () => {
    drawPlaster(ctx, '#5c5247', '#413932', 401);
    // Twin stone arches
    ctx.fillStyle = '#2d2722';
    for (const cx of [38, 90]) {
      ctx.beginPath();
      ctx.moveTo(cx - 20, 92);
      ctx.lineTo(cx - 20, 48);
      ctx.arc(cx, 48, 20, Math.PI, 0);
      ctx.lineTo(cx + 20, 92);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#6c6257';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // Dark oak wainscoting
    drawWainscot(ctx, 88, '#281910', '#3d2718');
    // Wrought-iron chandelier & warm glow
    radialGlow(ctx, 64, 44, 3, 56, 'rgba(255,222,138,0.85)', 'rgba(255,156,64,0.34)');
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(63, 4, 2, 34);
    ctx.fillRect(42, 38, 44, 4);
    for (const cx of [46, 64, 82]) {
      ctx.fillStyle = '#fff0bc';
      ctx.beginPath();
      ctx.arc(cx, 35, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  withFace(1, 1, 1, 0, '#403831', () => {
    drawSideWall(ctx, {
      plasterTop: '#595046',
      plasterBot: '#403831',
      wood: '#2a1b12',
      wainscot: '#2a1b12',
      glowY: 50,
      glowCol: 'rgba(255,186,96,0.36)',
      seed: 402,
      arch: true,
    });
  });

  withFace(1, 1, 0, 1, '#39322b', () => {
    drawCeiling(ctx, {
      plaster: '#50473d',
      beam: '#261810',
      glowCol: 'rgba(255,188,104,0.3)',
      vault: true,
    });
  });

  withFace(1, 1, 1, 1, '#3c352f', () => {
    drawFloor(ctx, {
      plankA: '#4e463f',
      plankB: '#423b35',
      seam: '#27221e',
      stones: true,
      glowCol: 'rgba(255,182,92,0.3)',
    });
  });
}

let cachedAtlas = null;

/**
 * Procedural 512×512 medieval room atlas (2×2 room themes × 2×2 faces per theme).
 * Cached as a singleton; returns a 1×1 fallback DataTexture in Node/Vitest without DOM.
 */
export function interiorRoomAtlas() {
  if (cachedAtlas !== null) return cachedAtlas;

  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(new Uint8Array([140, 110, 75, 255]), 1, 1, THREE.RGBAFormat);
    fallback.name = 'interior-room-atlas';
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.wrapS = fallback.wrapT = THREE.ClampToEdgeWrapping;
    fallback.userData.sharedSurface = true;
    fallback.needsUpdate = true;
    cachedAtlas = fallback;
    return cachedAtlas;
  }

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3b2b1d';
    ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

    const withFace = (themeCol, themeRow, faceCol, faceRow, baseColor, drawFn) => {
      const ox = themeCol * THEME_SIZE + faceCol * FACE_SIZE;
      const oy = themeRow * THEME_SIZE + faceRow * FACE_SIZE;
      ctx.save();
      ctx.fillStyle = baseColor;
      ctx.fillRect(ox, oy, FACE_SIZE, FACE_SIZE);
      ctx.beginPath();
      ctx.rect(ox + FACE_PAD, oy + FACE_PAD, FACE_SIZE - FACE_PAD * 2, FACE_SIZE - FACE_PAD * 2);
      ctx.clip();
      ctx.translate(ox, oy);
      drawFn();
      ctx.restore();
    };

    drawThemeHearth(ctx, withFace);
    drawThemeParlour(ctx, withFace);
    drawThemeStudy(ctx, withFace);
    drawThemeHall(ctx, withFace);
  }

  const atlas = new THREE.CanvasTexture(canvas);
  atlas.name = 'interior-room-atlas';
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.userData.sharedSurface = true;
  atlas.needsUpdate = true;
  cachedAtlas = atlas;
  return cachedAtlas;
}

/**
 * TSL ray-box interior mapping for medieval windows.
 * Projects a 3D parallax room behind flat leaded glass using the procedural room atlas.
 */
export function interiorMappedRoom({ dusk = float(0), fire = float(0), lamp = float(1), evening = float(1) } = {}) {
  const N = normalize(normalWorld);
  const upAxis = mix(vec3(0, 1, 0), vec3(0, 0, 1), step(float(0.95), abs(N.y)));
  const T = normalize(cross(upAxis, N));
  const B = cross(N, T);

  // Local room-cell coordinates in [-0.5, 0.5] (~1.8m × 2.1m bay)
  const cellUv = fract(uv().mul(vec2(0.55, 0.48)));
  const rx = cellUv.x.sub(0.5);
  const ry = cellUv.y.sub(0.5);

  // Deterministic room theme selection (0..3) from world bay position
  const cellXZ = floor(positionWorld.xz.mul(0.28));
  const cellY = floor(positionWorld.y.mul(0.35));
  const seed = cellXZ.x.mul(12.9898).add(cellXZ.y.mul(78.233)).add(cellY.mul(37.719));
  const themeIdx = min(floor(fract(sin(seed).mul(43758.5453)).mul(4.0)), float(3.0));
  const themeCol = fract(themeIdx.mul(0.5)).mul(2.0);
  const themeRow = floor(themeIdx.mul(0.5));

  // Transform incoming view ray into room space (z points outward along N)
  const V = normalize(positionWorld.sub(cameraPosition));
  const vx = dot(V, T);
  const vy = dot(V, B);
  const vz = min(dot(V, N), float(-0.08));

  // Analytic ray-box intersection against x = ±0.5, y = ±0.5, z = -ROOM_DEPTH
  const posX = step(float(0), vx);
  const posY = step(float(0), vy);
  const vxSafe = mix(min(vx, float(-0.0001)), max(vx, float(0.0001)), posX);
  const vySafe = mix(min(vy, float(-0.0001)), max(vy, float(0.0001)), posY);

  const tx = posX.sub(0.5).sub(rx).div(vxSafe);
  const ty = posY.sub(0.5).sub(ry).div(vySafe);
  const tz = float(-ROOM_DEPTH).div(vz);
  const t = min(min(tx, ty), tz);

  const hx = rx.add(vx.mul(t));
  const hy = ry.add(vy.mul(t));
  const depthU = vz.mul(t).negate().div(ROOM_DEPTH);

  // Branchless face selection: back (0,0), side (1,0), ceiling (0,1), floor (1,1)
  const isBack = step(tz, tx).mul(step(tz, ty));
  const isSide = isBack.oneMinus().mul(step(tx, ty));
  const isHoriz = isBack.oneMinus().mul(isSide.oneMinus());
  const isFloor = isHoriz.mul(posY.oneMinus());

  const faceU = clamp(mix(hx.add(0.5), depthU, isSide), float(0.03), float(0.97));
  const faceV = clamp(mix(hy.add(0.5), depthU, isHoriz), float(0.03), float(0.97));

  const faceCol = isSide.add(isFloor);
  const faceRow = isHoriz;

  const atlasU = themeCol.mul(0.5).add(faceCol.mul(0.25)).add(faceU.mul(0.25));
  const atlasV = float(1).sub(themeRow).mul(0.5).add(float(1).sub(faceRow).mul(0.25)).add(faceV.mul(0.25));

  const sample = texture(interiorRoomAtlas(), vec2(atlasU, atlasV)).rgb;

  // 3D box-corner AO + gentle depth recession
  const uEdge = min(faceU, faceU.oneMinus());
  const vEdge = min(faceV, faceV.oneMinus());
  const cornerAo = smoothstep(float(0.0), float(0.22), uEdge).mul(smoothstep(float(0.0), float(0.22), vEdge));
  const depthAo = mix(float(1.0), float(0.82), depthU);
  const shaded = sample.mul(mix(float(0.45), float(1.0), cornerAo)).mul(depthAo);

  // Daytime cool-shaded parallax vs rich warm dusk/hearth firelight
  const dayRoom = shaded.mul(vec3(0.28, 0.27, 0.24));
  const hearthBoost = mix(float(0.92), float(1.08), max(dusk, fire));
  const litRoom = shaded.mul(vec3(1.9, 1.35, 0.72)).mul(lamp).mul(evening).mul(hearthBoost);

  return { dayRoom, litRoom };
}
