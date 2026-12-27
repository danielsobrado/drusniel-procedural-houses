import { Mesh, MeshBasicNodeMaterial, type Material, type Side } from 'three/webgpu';

/** What one does not see through. */
const SOLID = new Set(['stone', 'mortar', 'wood', 'roof', 'room']);
const materials = new Map<Side, MeshBasicNodeMaterial>();

function depthMaterial(side: Side): MeshBasicNodeMaterial {
  let material = materials.get(side);
  if (!material) {
    material = new MeshBasicNodeMaterial({ side, colorWrite: false, fog: false });
    material.name = 'first-depth';
    materials.set(side, material);
  }
  return material;
}

/** Draws a mesh's depth before every colour, so that a pixel behind it is thrown away before it is shaded. */
export function firstDepth(mesh: Mesh): void {
  const own = mesh.material as Material;
  if (own.transparent || !SOLID.has(own.userData.workshopSlot as string)) return;
  const depth = new Mesh(mesh.geometry, depthMaterial(own.side));
  depth.name = 'first-depth';
  depth.renderOrder = -2;
  depth.raycast = () => undefined;
  mesh.add(depth);
}
