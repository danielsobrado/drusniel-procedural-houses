import * as THREE from 'three/webgpu';
import { materialColor, uv } from 'three/tsl';
import { gradeHouseMaterial } from '../../materials/houseGrade.js';
import { NOISE, planarNoise } from '../../materials/houseNoise.js';
import { applyPreset } from '../../workshop/ProceduralWorkshopComponentParts.js';
import { getWorkshopMaterialPreset } from '../../workshop/ProceduralWorkshopMaterialConfig.js';
import { proceduralNormalTexture, surfaceBumpTexture, surfaceRoughnessTexture } from '../../workshop/ProceduralWorkshopMaterials.js';
import { stoneSurfaceProfile } from '../../workshop/ProceduralWorkshopStoneSurfaceConfig.js';
import { applyStoneGrain, sharedStoneGrainTexture } from '../../workshop/StoneGrain.js';
import { WORKSHOP_UV_DENSITY } from '../../workshop/WorkshopProjectedUv.js';
import { constructionStyle } from '../masonry/ConstructionStyleCatalog.js';
import { mortarProfile } from './ConstructionMortarConfig.js';
import { moveStones, sinkFilling } from './stoneMotion.js';

/** The kernel takes only built-in presets for walls, so an empty library is enough to look them up in. */
const NO_LIBRARY = Object.freeze({ materialLibrary: Object.freeze({ presets: Object.freeze({}), sources: Object.freeze({}) }) });
/** One set of maps for all walls: their stones differ in shape and colour already. */
const MAP_SEED = 7;
/** At which every amount of moss and dirt holds as written for houses. */
const WEATHERING = 0.35;

/** Chips and wear inside each stone, as a brightness that keeps its mean. */
function applyFaceWear(material, { strength, metres }) {
  const point = uv().div(WORKSHOP_UV_DENSITY * metres);
  const wear = planarNoise(NOISE.patch, point.mul(9)).mul(0.6).add(planarNoise(NOISE.grit, point.mul(26)).mul(0.4)).sub(0.5);
  material.colorNode = materialColor.mul(wear.mul(strength).add(1));
}

function stoneMaterial(style, preset) {
  const { material: surface } = stoneSurfaceProfile(style.stonePalette);
  let material = new THREE.MeshStandardNodeMaterial({ color: '#ffffff', roughness: 1, metalness: 0, vertexColors: true, flatShading: surface.flatShading });
  material.bumpMap = surfaceBumpTexture(MAP_SEED, surface.bumpTextureScale);
  material.bumpScale = surface.bumpScale;
  material.roughnessMap = surfaceRoughnessTexture(MAP_SEED + 101, {
    base: surface.roughnessBase, variation: surface.roughnessVariation, broadScale: surface.roughnessBroadScale,
  });
  if (style.detail >= 2) material.normalMap = proceduralNormalTexture(surface.normalKind ?? (style.irregularity > 0.5 ? 'granite' : 'stoneBlock'), MAP_SEED + 503);
  if (Number.isFinite(surface.constructionNormalScale)) material.normalScale.setScalar(surface.constructionNormalScale);
  if (preset) {
    const plain = material;
    material = applyPreset(plain, preset, NO_LIBRARY);
    plain.dispose();
  } else if (style.faceDetail) applyFaceWear(material, style.faceDetail);
  return applyStoneGrain(material, sharedStoneGrainTexture(), {
    albedo: surface.grainAlbedo, roughness: surface.grainRoughness, bump: surface.grainBump, uvDensity: WORKSHOP_UV_DENSITY,
  });
}

function createSet(record, weather) {
  const style = constructionStyle(record.style.key);
  const { stone: stoneId, mortar: mortarId } = record.style.materials;
  const presetOf = (id) => (id ? getWorkshopMaterialPreset(NO_LIBRARY, id) : null);
  const { color, roughness } = mortarProfile(style.key);
  const plainMortar = new THREE.MeshStandardNodeMaterial({ color, roughness });
  const set = {
    stone: stoneMaterial(style, presetOf(stoneId)),
    mortar: applyPreset(plainMortar, presetOf(mortarId), NO_LIBRARY),
    foliage: new THREE.MeshStandardNodeMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide }),
  };
  moveStones(set.stone);
  sinkFilling(set.mortar);
  for (const [slot, material] of Object.entries(set)) {
    material.userData.workshopSlot = slot;
    // Where a capping stone is gone the filling lies open, and things take root in it.
    gradeHouseMaterial(material, slot, { plastered: false, weather, weathering: WEATHERING, seed: 0, growth: slot === 'mortar' ? 5 : 1 });
  }
  return set;
}

const cache = new Map();
const weatherIds = new WeakMap();
let nextWeather = 1;

/**
 * The materials of a wall. Walls of one style and weather share them.
 *
 * @returns {{ materials: Record<string, THREE.Material>, release: () => void }}
 */
export function acquireWallMaterials(record, weather) {
  if (!weatherIds.has(weather)) weatherIds.set(weather, nextWeather++);
  const { key, materials: { stone, mortar } } = record.style;
  const id = [key, stone ?? '', mortar ?? '', weatherIds.get(weather)].join('|');
  let entry = cache.get(id);
  if (!entry) {
    entry = { materials: createSet(record, weather), users: 0 };
    cache.set(id, entry);
  }
  entry.users += 1;
  let held = true;
  return {
    id,
    materials: entry.materials,
    release() {
      if (!held) return;
      held = false;
      entry.users -= 1;
      if (entry.users > 0) return;
      for (const material of Object.values(entry.materials)) material.dispose();
      cache.delete(id);
    },
  };
}
