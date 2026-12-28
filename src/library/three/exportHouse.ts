import { BufferAttribute, Color, Group, Mesh, MeshStandardMaterial, type BufferGeometry, type MeshStandardNodeMaterial, type Object3D } from 'three/webgpu';
import { gradeHouseColor, HOUSE_AO_ATTRIBUTE } from '../../kernel/materials/houseGrade.js';
import { textureMean } from '../../kernel/materials/houseMean.js';
import { STONE_FROM_ATTRIBUTE, STONE_PIVOT_ATTRIBUTE } from '../../kernel/construction/render/stoneMotion.js';
import { HOUSE_ROOM_ATTRIBUTE, HOUSE_SURFACE_ATTRIBUTE } from '../../kernel/materials/houseRooms.js';
import { serializeHouseRecipe, type HouseRecipe } from '../HouseRecipe';
import { serializeWalls } from '../walls/Wall';
import type { HouseObject } from './houseObject';
import { ICICLES } from './icicles';
import { disposeWithMaps, mapsReady, texturedMaterial } from './texturedMaterial';
import type { WallObject } from './wallObject';

export interface ExportGlbOptions {
  /** Colour, relief, gloss and shade as maps, in the palette the library draws. Without it: plain colours, a tenth of the size. Needs a page. */
  readonly textures?: boolean;
  readonly signal?: AbortSignal;
}

/** Glass and flames are no scans. */
const BARE = new Set(['recess', 'glow', 'water']);
const slotOf = (material: MeshStandardNodeMaterial): string => String(material.userData.workshopSlot ?? material.name);

function exported(source: MeshStandardNodeMaterial, textures: boolean): MeshStandardMaterial {
  const slot = slotOf(source);
  const material = textures && !BARE.has(slot) ? texturedMaterial(source) : new MeshStandardMaterial({
    color: source.color, roughness: source.roughness, metalness: source.metalness, side: source.side, vertexColors: true
  });
  material.name = slot;
  if (slot === 'recess') {
    material.color.set('#2a3436');
    material.roughness = 0.15;
  }
  if (slot === 'glow') {
    material.emissive.copy(source.emissive);
    material.emissiveIntensity = source.emissiveIntensity;
  }
  return material;
}

/** Turns what a vertex is painted into what the library would show there, for a material whose texture is multiplied in later. */
function palette(source: MeshStandardNodeMaterial): (color: Color) => Color {
  const texture = textureMean(source.map) as Color;
  return (color) => {
    gradeHouseColor(color.multiply(source.color).multiply(texture), source.userData.houseFamily as string);
    return color.setRGB(...([['r', color.r], ['g', color.g], ['b', color.b]] as const).map(([channel, value]) => Math.min(1, value / Math.max(texture[channel], 0.01))) as [number, number, number]);
  };
}

/** Shade goes into the vertex colours, where every viewer shows it. */
function exportedGeometry(source: BufferGeometry, paint: ((color: Color) => Color) | null): BufferGeometry {
  const geometry = source.clone();
  for (const name of [HOUSE_AO_ATTRIBUTE, HOUSE_ROOM_ATTRIBUTE, HOUSE_SURFACE_ATTRIBUTE, STONE_PIVOT_ATTRIBUTE, STONE_FROM_ATTRIBUTE]) geometry.deleteAttribute(name);
  const color = geometry.getAttribute('color');
  const shade = source.getAttribute(HOUSE_AO_ATTRIBUTE);
  const baked = new Float32Array(shade.count * 3);
  const one = new Color();
  for (let i = 0; i < shade.count; i += 1) {
    if (color) one.setRGB(color.getX(i), color.getY(i), color.getZ(i));
    else one.setRGB(1, 1, 1);
    paint?.(one);
    one.multiplyScalar(0.35 + 0.65 * shade.getX(i)).toArray(baked, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(baked, 3));
  return geometry;
}

async function exportGlb(name: string, sources: readonly Object3D[], extras: Readonly<Record<string, string>>, { textures = false, signal }: ExportGlbOptions): Promise<Blob> {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const meshes: Mesh<BufferGeometry, MeshStandardNodeMaterial>[] = [];
  for (const source of sources) source.traverse((child) => { if (child instanceof Mesh && child.name !== ICICLES) meshes.push(child as (typeof meshes)[number]); });
  if (textures) await Promise.all([...new Set(meshes.map(({ material }) => material))].map((material) => mapsReady(material, slotOf(material), signal)));
  const materials = new Map<MeshStandardNodeMaterial, MeshStandardMaterial>();
  const root = new Group();
  root.name = name;
  root.userData = { ...extras };
  try {
    for (const { geometry, material: source, name: part } of meshes) {
      signal?.throwIfAborted();
      const material = materials.get(source) ?? exported(source, textures);
      materials.set(source, material);
      const copy = new Mesh(exportedGeometry(geometry, textures && !BARE.has(slotOf(source)) ? palette(source) : null), material);
      copy.name = part;
      root.add(copy);
    }
    const result = await new GLTFExporter().parseAsync(root, { binary: true });
    signal?.throwIfAborted();
    return new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
  } finally {
    for (const child of root.children) (child as Mesh).geometry.dispose();
    for (const material of materials.values()) disposeWithMaps(material);
  }
}

/** The nearest level as a binary glTF, with the recipe in its extras so that it can be built again. */
export async function exportHouseGlb(house: HouseObject, recipe: HouseRecipe, options: ExportGlbOptions = {}): Promise<Blob> {
  const single = house.object.children.some((child) => child instanceof Mesh);
  const near = single ? house.object : house.object.children[0];
  return exportGlb('house', near ? [near] : [], { houseRecipe: serializeHouseRecipe(recipe) }, options);
}

/** Walls as one binary glTF, with their plans in its extras. */
export async function exportWallsGlb(walls: readonly WallObject[], options: ExportGlbOptions = {}): Promise<Blob> {
  return exportGlb('walls', walls.map(({ object }) => object), { walls: serializeWalls(walls.map(({ wall }) => wall)) }, options);
}
