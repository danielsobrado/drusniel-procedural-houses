import { Vector4 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { disposeUnusedModelMaterials } from './assets/modelParts.js';
import { LIMEWASH, createRoomMaterial } from './materials/houseRooms.js';
import { applyPreset } from './workshop/ProceduralWorkshopComponentParts.js';
import { planWorkshopComposition } from './workshop/ProceduralWorkshopComposition.js';
import { createGradedWorkshopMaterials, withHouseMaterialSettings } from './workshop/ProceduralWorkshopGradedMaterials.js';
import { hasPlasterWalls } from './workshop/ProceduralWorkshopMaterials.js';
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

/** Whether the body of a wall is masonry, and not boards or a render that was painted already. */
const isStonework = (recipe, preset) => (preset ? /mortar|masonry|stone|rubble/u.test(preset) && !/plaster|plank/u.test(preset) : !hasPlasterWalls(recipe));

/** Paint for the street is worn off or washed over inside. */
const isRender = (recipe, preset) => (preset ? /plaster/u.test(preset) : hasPlasterWalls(recipe));

/**
 * The materials for geometry that was built elsewhere. Textures are made here, on the page's own thread.
 *
 * @param {object} recipe normalized
 * @param {{ slot: string, preset: ?string }[]} wanted
 * @param {{ weather: object, bakedAo: boolean, shafts?: ?object }} given `shafts` for a house with rooms
 */
export function createHouseMaterialSet(recipe, wanted, given) {
  const settings = { ...given, eave: uniform(new Vector4()) };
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
    const material = applyPreset(base[slot], preset ? getWorkshopMaterialPreset(recipe, preset) : null, recipe);
    if (settings.shafts) material[LIMEWASH] = slot === 'mortar' && (isStonework(recipe, preset) ? 1 : isRender(recipe, preset) ? 0.55 : 0);
    byKey.set(key, material);
  }
  const used = new Set(byKey.values());
  disposeUnusedModelMaterials(Object.values(base), used);
  return {
    get: (slot, preset) => byKey.get(`${slot}|${preset ?? ''}`),
    materials: [...used],
    /** The stone at the end of the eave, to be placed by who has the mesh. */
    eave: settings.eave.value,
    dispose: () => disposeUnusedModelMaterials(used),
  };
}
