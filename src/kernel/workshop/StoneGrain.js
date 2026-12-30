import { houseTextureUrl } from '../assets/assetUrl.js';
import * as THREE from 'three/webgpu';
import {
  bumpMap, dot, materialColor, materialNormal, materialRoughness, normalGeometry, rotate, sin, smoothstep, texture, uv, vec2, vec3,
} from 'three/tsl';
import {
  STONE_GRAIN_MEAN,
  STONE_GRAIN_METRES,
  STONE_GRAIN_FILE,
} from './StoneGrainConfig.js';

/**
 * Scanned micro-surface on near stones: pores, grit and roughness from a CC0
 * scan (assets/textures/stone-grain), layered over the Tiny Glade look rather
 * than replacing it. Brightness and roughness are factors around 1 (the bake's
 * mean is divided out), so the palette's vertex colour and the style's
 * roughness keep their averages; the height bumps on top of whatever normal
 * map the material already has, a style's or an imported preset's.
 */

/** How deep the pores of the scan are, against its swells. */
const PORES = 0.35;

/** Pecks of the chisel: the scan drawn out a little along one way, as drawn out more it looks like wood. And how deep they are. */
const STROKE = Object.freeze([0.4, 0.7]);
const STROKE_DEPTH = 1.1, STROKE_BRUISE = 0.12;
/** Holes in the stone: how deep they are, and how much darker. */
const PIT_DEPTH = 1.6, PIT_SHADE = 0.42;
/** Every facet was struck from its own side: radians off level, how far they spread, and how much a facet's slope turns them. */
const HELD = Object.freeze({ level: 0, spread: 1.5 }), BY_SLOPE = vec3(23, 31, 29);

let shared = null;

/** Loaded once per session on the first stone material, or null where images cannot load. */
export function sharedStoneGrainTexture() {
  if (shared === null) {
    if (typeof Image === 'undefined') {
      shared = false;
    } else {
      const grain = new THREE.TextureLoader().load(houseTextureUrl(STONE_GRAIN_FILE));
      grain.name = 'construction-stone-grain';
      grain.colorSpace = THREE.NoColorSpace;
      grain.wrapS = THREE.RepeatWrapping;
      grain.wrapT = THREE.RepeatWrapping;
      grain.anisotropy = 4;
      shared = grain;
    }
  }
  return shared || null;
}

/**
 * @param options.albedo 0..1 share of the scan's brightness variation
 * @param options.roughness 0..1 share of its roughness variation
 * @param options.bump bump scale of its height, 0 for none
 * @param options.tooling 0..1 how plainly the strokes of the chisel show, 0 for none
 * @param options.uvDensity the stone UVs' texels per metre
 */
export function applyStoneGrain(material, grain, { albedo, roughness, bump, tooling = 0, uvDensity }) {
  if (!grain) return material;
  const at = uv().div(uvDensity * STONE_GRAIN_METRES), sample = texture(grain, at);
  const held = sin(dot(normalGeometry, BY_SLOPE)).mul(HELD.spread).add(HELD.level);
  // Both are cut off sharp out of the soft scan: a groove and a hole have a brink.
  const groove = tooling > 0 ? smoothstep(0.6, 0.72, texture(grain, rotate(at, held).mul(vec2(...STROKE))).r) : null;
  const pit = smoothstep(0.44, 0.3, sample.r);
  const factor = (channel, strength) => channel.div(STONE_GRAIN_MEAN).sub(1).mul(strength).add(1);
  material.colorNode = (material.colorNode ?? materialColor).mul(factor(sample.r, albedo));
  // Pecks are pale with bruised stone, holes dark: they show in the shade too, where no light rakes them.
  if (groove) material.colorNode = material.colorNode.mul(groove.mul(STROKE_BRUISE).sub(pit.mul(PIT_SHADE)).mul(tooling).add(1));
  material.roughnessNode = (material.roughnessNode ?? materialRoughness).mul(factor(sample.b, roughness)).clamp(0, 1);
  // The height is broad and soft; the pores that the light picks out near by are in the brightness.
  const height = sample.g.add(sample.r.mul(PORES));
  if (bump > 0) material.normalNode = bumpMap(groove ? height.sub(groove.mul(STROKE_DEPTH).add(pit.mul(PIT_DEPTH)).mul(tooling)) : height, bump, materialNormal);
  material.needsUpdate = true;
  return material;
}
