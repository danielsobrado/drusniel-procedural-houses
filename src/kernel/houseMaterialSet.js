import { disposeUnusedModelMaterials } from './assets/modelParts.js';
import { createRoomMaterial } from './materials/houseRooms.js';
import { applyPreset } from './workshop/ProceduralWorkshopComponentParts.js';
import { planWorkshopComposition } from './workshop/ProceduralWorkshopComposition.js';
import { createGradedWorkshopMaterials, withHouseMaterialSettings } from './workshop/ProceduralWorkshopGradedMaterials.js';
import { getWorkshopMaterialPreset } from './workshop/ProceduralWorkshopMaterialConfig.js';
import { createCompositionMaterials, finishCompositionMaterials } from './workshop/WorkshopCompositionMaterials.js';

function slotMaterials(recipe, slots) {
  if (recipe.composition.primitives.length === 0) return createGradedWorkshopMaterials(recipe);
  const shaped = planWorkshopComposition(recipe).shapePlans.length > 0;
  const materials = createCompositionMaterials(recipe, shaped);
  // Plain volumes know only `walls` and `roof`.
  materials.mortar ??= materials.walls;
  finishCompositionMaterials(materials, recipe, new Set(slots.map((slot) => materials[slot]).filter(Boolean)), shaped);
  return materials;
}

/**
 * The materials for geometry that was built elsewhere. Textures are made here, on the page's own thread.
 *
 * @param {object} recipe normalized
 * @param {{ slot: string, preset: ?string }[]} wanted
 * @param {{ weather: object, bakedAo: boolean, shafts?: ?object }} settings `shafts` for a house with rooms
 */
export function createHouseMaterialSet(recipe, wanted, settings) {
  const slots = [...new Set(wanted.map(({ slot }) => slot).filter((slot) => slot !== 'room'))];
  const base = withHouseMaterialSettings(settings, () => slotMaterials(recipe, slots));
  const byKey = new Map();
  for (const { slot, preset } of wanted) {
    const key = `${slot}|${preset ?? ''}`;
    if (byKey.has(key)) continue;
    if (slot === 'room') {
      byKey.set(key, createRoomMaterial(settings));
      continue;
    }
    if (!base[slot]) throw new Error(`This house has no ${slot} material.`);
    byKey.set(key, applyPreset(base[slot], preset ? getWorkshopMaterialPreset(recipe, preset) : null, recipe));
  }
  const used = new Set(byKey.values());
  disposeUnusedModelMaterials(Object.values(base), used);
  return {
    get: (slot, preset) => byKey.get(`${slot}|${preset ?? ''}`),
    materials: [...used],
    dispose: () => disposeUnusedModelMaterials(used),
  };
}
