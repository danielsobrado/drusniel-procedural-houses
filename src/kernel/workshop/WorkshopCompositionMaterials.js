import * as THREE from 'three/webgpu';
import { applyShapeSurfaceMaterials } from './shapes/ShapeSurfaceMaterials.js';
import { gradeWorkshopMaterials } from './ProceduralWorkshopGradedMaterials.js';
import { isGeometryOnly } from './WorkshopGeometryMode.js';

function material(slot, color, options = {}) {
  const result = new THREE.MeshStandardNodeMaterial({
    color,
    roughness: options.roughness ?? 0.9,
    metalness: options.metalness ?? 0,
    vertexColors: options.vertexColors ?? false,
  });
  result.userData.workshopSlot = slot;
  return result;
}

/**
 * The bare materials of a free-form composition; `walls` and `mortar` are the same one.
 *
 * @param {object} recipe normalized
 * @param {boolean} shaped whether it has registered shapes, or only plain volumes
 */
export function createCompositionMaterials(recipe, shaped) {
  const materials = {
    walls: material('mortar', '#b69b70', { vertexColors: shaped }),
    roof: material('roof', '#566864', { roughness: 0.82, vertexColors: true }),
  };
  if (!shaped) return materials;
  materials.mortar = materials.walls;
  materials.stone = material('stone', recipe.style === 'granite' ? '#a29d90' : '#d5c3a1', { vertexColors: true });
  materials.wood = material('wood', '#7c553a', { vertexColors: true });
  materials.foliage = material('foliage', '#648a48', { vertexColors: true });
  materials.metal = material('metal', '#7f715b', { roughness: 0.52, metalness: 0.35, vertexColors: true });
  materials.recess = material('recess', '#719293', { roughness: 0.55, vertexColors: true });
  materials.water = material('water', '#ffffff', { roughness: 0.12, vertexColors: true });
  materials.glow = new THREE.MeshStandardNodeMaterial({
    color: '#ffe2a8',
    roughness: 0.38,
    metalness: 0,
    emissive: '#ff6e24',
    emissiveIntensity: 1.35,
    vertexColors: true,
  });
  materials.glow.userData.workshopSlot = 'glow';
  materials.walls.color.set(
    recipe.finish === 'ochre' ? '#d3aa71' : recipe.finish === 'rose' ? '#caa395' : '#e2d5b9',
  );
  materials.roof.color.set(recipe.topStyle === 'terracotta' ? '#a95f42' : '#405563');
  materials.foliage.color.set('#ffffff');
  materials.foliage.side = THREE.DoubleSide;
  return materials;
}

/** Give the materials that are in use their surfaces, weather and glass. */
export function finishCompositionMaterials(materials, recipe, retained, shaped) {
  if (isGeometryOnly()) return;
  if (shaped) applyShapeSurfaceMaterials(materials, recipe, retained);
  gradeWorkshopMaterials(
    Object.fromEntries(Object.entries(materials).filter(([, entry]) => retained.has(entry))),
    recipe,
  );
}
