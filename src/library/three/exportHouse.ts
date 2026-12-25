import { BufferAttribute, Group, Mesh, MeshStandardMaterial, type BufferGeometry, type Material, type MeshStandardNodeMaterial, type Object3D } from 'three/webgpu';
import { HOUSE_AO_ATTRIBUTE } from '../../kernel/materials/houseGrade.js';
import { serializeHouseRecipe, type HouseRecipe } from '../HouseRecipe';
import { serializeWalls } from '../walls/Wall';
import type { HouseObject } from './houseObject';
import type { WallObject } from './wallObject';

/** glTF knows no weathering shader: base colour, vertex colour and maps go along, moss and snow stay behind. */
function plainMaterial(source: MeshStandardNodeMaterial): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    name: String(source.userData.workshopSlot ?? source.name),
    color: source.color,
    roughness: source.roughness,
    metalness: source.metalness,
    side: source.side,
    vertexColors: true
  });
  if (source.userData.workshopSlot === 'recess') {
    material.color.set('#2a3436');
    material.roughness = 0.15;
  }
  if (source.userData.workshopSlot === 'glow') {
    material.emissive.copy(source.emissive);
    material.emissiveIntensity = source.emissiveIntensity;
  }
  return material;
}

/** Shade goes into the vertex colours, where every viewer shows it. */
function plainGeometry(source: BufferGeometry): BufferGeometry {
  const geometry = source.clone();
  geometry.deleteAttribute(HOUSE_AO_ATTRIBUTE);
  const color = geometry.getAttribute('color');
  const shade = source.getAttribute(HOUSE_AO_ATTRIBUTE);
  const baked = new Float32Array(shade.count * 3);
  for (let i = 0; i < shade.count; i += 1) {
    const open = 0.35 + 0.65 * shade.getX(i);
    baked[i * 3] = open * (color?.getX(i) ?? 1);
    baked[i * 3 + 1] = open * (color?.getY(i) ?? 1);
    baked[i * 3 + 2] = open * (color?.getZ(i) ?? 1);
  }
  geometry.setAttribute('color', new BufferAttribute(baked, 3));
  return geometry;
}

async function exportGlb(name: string, sources: readonly Object3D[], extras: Readonly<Record<string, string>>): Promise<Blob> {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const materials = new Map<string, MeshStandardMaterial>();
  const root = new Group();
  root.name = name;
  root.userData = { ...extras };
  for (const source of sources) {
    source.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const key = (child.material as Material).uuid;
      const material = materials.get(key) ?? plainMaterial(child.material as MeshStandardNodeMaterial);
      materials.set(key, material);
      const copy = new Mesh(plainGeometry(child.geometry as BufferGeometry), material);
      copy.name = child.name;
      root.add(copy);
    });
  }
  try {
    const result = await new GLTFExporter().parseAsync(root, { binary: true });
    return new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
  } finally {
    for (const child of root.children) (child as Mesh).geometry.dispose();
    for (const material of materials.values()) material.dispose();
  }
}

/** The nearest level as a binary glTF, with the recipe in its extras so that it can be built again. */
export async function exportHouseGlb(house: HouseObject, recipe: HouseRecipe): Promise<Blob> {
  const single = house.object.children.some((child) => child instanceof Mesh);
  const near = single ? house.object : house.object.children[0];
  return exportGlb('house', near ? [near] : [], { houseRecipe: serializeHouseRecipe(recipe) });
}

/** Walls as one binary glTF, with their plans in its extras. */
export async function exportWallsGlb(walls: readonly WallObject[]): Promise<Blob> {
  return exportGlb('walls', walls.map(({ object }) => object), { walls: serializeWalls(walls.map(({ wall }) => wall)) });
}
