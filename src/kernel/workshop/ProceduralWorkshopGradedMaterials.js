import * as THREE from 'three/webgpu';
import { gradeHouseMaterial } from '../materials/houseGrade.js';
import { HOUSE_WEATHER } from '../materials/houseWeather.js';
import { glazeWindowRecess } from '../materials/windowGlass.js';
import { createWorkshopMaterials, hasPlasterWalls, roofPaletteMean } from './ProceduralWorkshopMaterials.js';
import { isGeometryOnly } from './WorkshopGeometryMode.js';

export const MATERIAL_SLOTS = Object.freeze(['stone', 'mortar', 'wood', 'roof', 'metal', 'foliage', 'recess', 'glow']);

let settings = Object.freeze({ weather: HOUSE_WEATHER, bakedAo: false, shafts: null });

/** Use this weather, and baked shade or not, for the materials made inside `generate`. */
export function withHouseMaterialSettings(next, generate) {
  const previous = settings;
  settings = Object.freeze({ ...settings, ...next });
  try {
    return generate();
  } finally {
    settings = previous;
  }
}

function standIns(recipe) {
  return Object.freeze(Object.fromEntries(MATERIAL_SLOTS.map((slot) => {
    const material = new THREE.MeshBasicMaterial();
    material.userData.workshopSlot = slot;
    if (slot === 'roof') material.userData.vertexColorFill = roofPaletteMean(recipe.topStyle);
    return [slot, material];
  })));
}

/** Finish a set of slot materials: palette, weather and leaded windows. */
export function gradeWorkshopMaterials(materials, recipe) {
  const options = {
    ...settings,
    plastered: hasPlasterWalls(recipe),
    weathering: recipe.weathering,
    // One building's weathering, the same after every rebuild.
    seed: ((Number(recipe.seed) || 0) * 0.6180339887) % 1,
  };
  const done = new Set();
  for (const [slot, material] of Object.entries(materials)) {
    if (slot === 'recess' || done.has(material)) continue;
    done.add(material);
    gradeHouseMaterial(material, material.userData.workshopSlot ?? slot, options);
  }
  if (materials.recess) glazeWindowRecess(materials.recess, settings.weather, settings.shafts);
  return materials;
}

/** The materials of an archetype's house, finished as it is seen in the world. */
export function createGradedWorkshopMaterials(recipe) {
  return isGeometryOnly() ? standIns(recipe) : gradeWorkshopMaterials(createWorkshopMaterials(recipe), recipe);
}
