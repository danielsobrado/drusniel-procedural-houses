import { distanceMaterials } from '../../kernel/materials/distanceBake.js';
import { detailBounds, detailError, ProjectedHouseLOD, type ViewportHeight } from './projectedDetail';
import { Group, Mesh, type Material, type Object3D, type Vector4 } from 'three/webgpu';
import { createHouseMaterialSet } from '../../kernel/houseMaterialSet.js';
import type { HouseLevel, HouseMesh, HousePart } from '../HouseMesh';
import type { HouseRecipe } from '../HouseRecipe';
import { createDoorAir } from './doorAir';
import { placeEaveStone } from './eaveStone';
import { moveStones } from '../../kernel/construction/render/stoneMotion.js';
import { createHouseMotion, type HouseMotion } from './houseMotion';
import { createIcicles } from './icicles';
import { firstDepth } from './firstDepth';
import { createHouseGeometry } from './houseGeometry';
import { HOUSE_SUN_SHAFTS, shaftUniforms, type SunShafts } from './sunShafts';
import { HOUSE_WEATHER, type HouseWeather } from './houseWeather';

export interface HouseObjectOptions {
  readonly weather?: HouseWeather;
  readonly geometrySource?: HouseObject;
  readonly roomBlend?: { previous: import('three/webgpu').DataTexture; amount: {value: number} };
  readonly roomMap?: import('three/webgpu').DataTexture;
  /** The sunbeams that a house with rooms is drawn with. */
  readonly shafts?: SunShafts;
  /** Bring its stones, beams and tiles to their places one by one, as its people build: from nothing with `true`, or out of the house whose place it takes. Its first mesh needs `pieces`. Call `advance` on every frame while its motion lasts. */
  readonly moving?: true | HouseObject;
  /** Multiplies the distances at which plainer levels take over. */
  readonly lodScale?: number;
  /** Physical viewport height, or a getter for a resizable canvas. */
  readonly viewportHeight?: ViewportHeight;
}

export interface HouseObject {
  readonly recipe: HouseRecipe;
  /** Stands on y = 0 with its middle near the origin. With several levels it is a THREE.LOD. */
  readonly object: Object3D;
  readonly meshes: readonly HouseMesh[];
  /** What is drawn of each mesh, in the same order. */
  readonly levels: readonly Group[];
  readonly materials: readonly Material[];
  /** How its pieces find their places, for a house made with `moving`. */
  readonly motion: HouseMotion | null;
  dispose(): void;
}

/** Distance, in house sizes, from which each level is drawn. */
const LEVEL_FROM: Readonly<Record<HouseLevel, number>> = { near: 0, street: 2, middle: 3.5, far: 9, shell: 16 };

/** Small things are looked at from nearer than their size asks for: they count as this many metres large. */
const SMALLEST = 6;

/** Metres from which a level is drawn, for a house whose finest mesh is `first`. */
export function levelDistance({ level }: HouseMesh, { bounds: { min, max } }: HouseMesh): number {
  return LEVEL_FROM[level] * Math.max(SMALLEST, ...[0, 1, 2].map((k) => (max[k] as number) - (min[k] as number)));
}

interface MaterialSet {
  readonly materials: Material[];
  readonly eave: Vector4;
  get(slot: string, preset: string | null): Material;
  dispose(): void;
}

/** Which part a mesh was made from, for picking. */
export function housePartOf(object: Object3D): HousePart | undefined {
  return object.userData.housePart as HousePart | undefined;
}

function levelObject(mesh: HouseMesh, materials: MaterialSet, baked: ReturnType<typeof distanceMaterials>, source?:Group): Group {
  const group = new Group();
  group.name = `house-${mesh.level}`;
  for (const part of mesh.parts) {
    const child = new Mesh((source?.children[group.children.length] as Mesh | undefined)?.geometry ?? createHouseGeometry(part), baked.get(materials.get(part.slot, part.preset), part.relief));
    child.name = part.region?.label ?? part.slot;
    child.castShadow = part.slot !== 'glow' && part.slot !== 'water' && part.slot !== 'recess';
    child.receiveShadow = part.slot !== 'glow';
    child.userData.housePart = part;
    group.add(child);
    // Rooms lie behind one another, and their surfaces are the dearest there are: only what is seen is shaded.
    if (part.room) firstDepth(child);
  }
  return group;
}

/** Dresses built meshes in materials and puts them in one object. */
export function createHouseObject(recipe: HouseRecipe, meshes: readonly HouseMesh[], options: HouseObjectOptions = {}): HouseObject {
  const [first] = meshes;
  if (!first) throw new Error('A house needs at least one level.');
  const { weather = HOUSE_WEATHER, shafts = HOUSE_SUN_SHAFTS, lodScale = 1 } = options;
  const wanted = meshes.flatMap(({ parts }) => parts.map(({ slot, preset }) => ({ slot, preset })));
  const materials = createHouseMaterialSet(recipe, wanted, {
    weather, bakedAo: true, shafts: meshes.some(({ parts }) => parts.some(({ room }) => room)) ? { ...shaftUniforms(shafts), roomMap: options.roomMap, roomBlend: options.roomBlend } : null
  }) as unknown as MaterialSet;
  placeEaveStone(first, materials.eave);
  if(options.geometrySource && (options.geometrySource.meshes!==meshes || options.moving || options.geometrySource.motion)) throw Error('Geometry sharing requires the same static design');
  const baked = distanceMaterials(weather);
  const levels = meshes.map((mesh,i) => levelObject(mesh, materials, baked, options.geometrySource?.levels[i]));
  const airs = meshes.flatMap(({ interior }, index) => {
    const air = interior && createDoorAir(interior, shaftUniforms(shafts) as object);
    if (air) levels[index]?.add(air);
    return air ? [air.material as Material] : [];
  });
  const ices = meshes.flatMap((mesh, index) => {
    const ice = createIcicles(mesh, recipe.seed, weather);
    if (ice) levels[index]?.add(ice);
    return ice ? [ice.material as Material] : [];
  });
  let motion: HouseMotion | null = null;
  if (options.moving && first.parts.some(({ stones }) => stones)) {
    for (const material of materials.materials) moveStones(material);
    const before = options.moving === true ? null : options.moving.motion;
    motion = createHouseMotion(meshes.flatMap(({ parts }, index) => parts.map((part, at) => {
      const child = (levels[index] as Group).children[at] as Mesh;
      return { part, geometry: child.geometry, object: child };
    })), recipe, first.bounds, before);
  }
  let object: Object3D = levels[0] as Group;
  if (levels.length > 1) {
    const errors = meshes.map(mesh => detailError(mesh, first, lodScale)).sort((a,b) => a-b);
    const lod = new ProjectedHouseLOD(detailBounds(meshes), errors, options.viewportHeight);
    levels.forEach((level, index) => {
      lod.addLevel(level, levelDistance(meshes[index] as HouseMesh, first) * lodScale, 0.08);
    });
    object = lod;
  }
  object.name = 'house';
  return {
    recipe,
    object,
    meshes,
    levels,
    materials: [...materials.materials, ...baked.materials()],
    motion,
    dispose() {
      object.removeFromParent();
      for (const level of levels) for (const child of level.children) if (!options.geometrySource || !housePartOf(child)) (child as Mesh).geometry.dispose();
      for (const extra of [...airs, ...ices]) extra.dispose();
      baked.dispose();
      materials.dispose();
    }
  };
}
