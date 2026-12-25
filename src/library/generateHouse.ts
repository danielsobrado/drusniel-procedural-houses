import type { BufferAttribute, BufferGeometry } from 'three';
import { bakeOcclusion } from '../kernel/occlusion.js';
import { weldGeometry } from '../kernel/weldGeometry.js';
import { createProceduralWorkshopComponentParts } from '../kernel/workshop/ProceduralWorkshopComponentParts.js';
import { withGeometryOnly } from '../kernel/workshop/WorkshopGeometryMode.js';
import type { HouseComponent, HouseLevel, HouseMesh, HousePart, HouseSlot } from './HouseMesh';
import { lighterHouse } from './lighterHouse';
import { boundsOf, type OpenPart } from './meshPieces';
import { normalizeHouseRecipe, type HouseRecipe, type HouseRecipeInput } from './HouseRecipe';

export interface GenerateHouseOptions {
  /** Keep every wall, roof, door and window as a part of its own, to pick or paint them. More draw calls. */
  readonly components?: boolean;
  readonly level?: HouseLevel;
}

interface KernelPart {
  readonly geometry: BufferGeometry;
  readonly material: { readonly userData: { readonly workshopSlot: HouseSlot } };
  readonly component?: { readonly id: string };
  readonly materialRegion?: { readonly id: string; readonly label: string; readonly family: string; readonly presetId?: string | null };
}

interface KernelComponent {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
  readonly parentId: string | null;
  readonly pivot: [number, number, number];
  readonly frameYaw: number;
}

type KernelParts = readonly KernelPart[] & {
  readonly components: readonly KernelComponent[];
  readonly stats: { readonly stones: number };
};

function kernelParts(recipe: HouseRecipe, components: boolean): KernelParts {
  return withGeometryOnly(() =>
    createProceduralWorkshopComponentParts(recipe, { separateRegions: components })) as unknown as KernelParts;
}

function array(geometry: BufferGeometry, name: string): Float32Array | null {
  return ((geometry.getAttribute(name) as BufferAttribute | undefined)?.array as Float32Array | undefined) ?? null;
}

function packPart(part: KernelPart): OpenPart {
  const { geometry, material, materialRegion: region } = part;
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const welded = weldGeometry({
    positions: array(geometry, 'position') as Float32Array,
    normals: array(geometry, 'normal') as Float32Array,
    uvs: array(geometry, 'uv'),
    colors: array(geometry, 'color'),
    indices: geometry.index?.array ?? null
  });
  geometry.dispose();
  return {
    ...welded,
    slot: material.userData.workshopSlot,
    preset: region?.presetId ?? null,
    region: region ? { id: region.id, label: region.label, family: region.family } : null,
    component: part.component?.id ?? null
  };
}

function measure(parts: readonly OpenPart[]): { triangles: number; vertices: number; bytes: number } {
  let triangles = 0;
  let vertices = 0;
  let bytes = 0;
  for (const part of parts) {
    triangles += part.indices.length / 3;
    vertices += part.positions.length / 3;
    bytes += part.positions.byteLength + part.normals.byteLength + part.indices.byteLength
      + (part.uvs?.byteLength ?? 0) + (part.colors?.byteLength ?? 0) + part.positions.length / 3;
  }
  return { triangles, vertices, bytes };
}

interface OpenHouse {
  readonly parts: readonly OpenPart[];
  readonly components: readonly KernelComponent[];
  readonly stones: number;
  readonly buildMs: number;
}

/** Everything but shade and levels. The middle and the far level start from the same plain house. */
function build(recipe: HouseRecipe, plain: boolean, components: boolean): OpenHouse {
  const start = performance.now();
  const built = kernelParts(plain ? normalizeHouseRecipe({ ...recipe, detail: 1, ivy: false }) : recipe, components);
  const parts = built.map(packPart).filter(({ indices }) => indices.length > 0);
  if (parts.length === 0) throw new Error('This recipe builds nothing.');
  return { parts, components: built.components, stones: built.stats.stones, buildMs: performance.now() - start };
}

function finish(recipe: HouseRecipe, house: OpenHouse, level: HouseLevel): HouseMesh {
  const start = performance.now();
  const open = level === 'near' ? house.parts : lighterHouse(house.parts, recipe, level);
  const occlusion = bakeOcclusion(open);
  const parts = open.map((part, index): HousePart => ({ ...part, occlusion: occlusion[index] as Uint8Array }));
  return {
    level,
    parts,
    components: house.components.map((component): HouseComponent => ({
      id: component.id,
      label: component.label,
      kind: component.kind,
      parent: component.parentId,
      pivot: component.pivot,
      yaw: component.frameYaw
    })),
    bounds: boundsOf(open),
    stats: { ...measure(open), stones: house.stones, buildMs: house.buildMs + performance.now() - start }
  };
}

/**
 * Builds one house. Takes from a few milliseconds for a lamp to a second or two for a large inn,
 * so in a page prefer `createHouseBuilder`, which does this in a worker.
 */
export function generateHouse(input: HouseRecipeInput, options: GenerateHouseOptions = {}): HouseMesh {
  const { level = 'near', components = false } = options;
  const [mesh] = generateHouseLevels(input, [level], components);
  return mesh as HouseMesh;
}

/** The same house at several levels of detail, in the order asked for. Quicker than one call for each. */
export function generateHouseLevels(
  input: HouseRecipeInput,
  levels: readonly HouseLevel[] = ['near', 'middle', 'far'],
  components = false
): HouseMesh[] {
  const recipe = normalizeHouseRecipe(input);
  let plain: OpenHouse | undefined;
  return levels.map((level) => {
    if (level === 'near') return finish(recipe, build(recipe, false, components), level);
    plain ??= build(recipe, true, false);
    return finish(recipe, plain, level);
  });
}
