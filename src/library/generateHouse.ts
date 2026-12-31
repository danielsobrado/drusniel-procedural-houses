import { craft } from '../kernel/craft/settings.generated.js';
import type { BufferAttribute, BufferGeometry } from 'three';
import { bakeOcclusion } from '../kernel/occlusion.js';
import { weldGeometry } from '../kernel/weldGeometry.js';
import { createProceduralWorkshopComponentParts } from '../kernel/workshop/ProceduralWorkshopComponentParts.js';
import { withOpenHouse, withShutHouse } from '../kernel/workshop/OpenHouseMode.js';
import { withDistanceBake, withGeometryOnly, withShell, withStreetDetail } from '../kernel/workshop/WorkshopGeometryMode.js';
import { isFullLevel, meshBytes, type HouseComponent, type HouseFire, type HouseLevel, type HouseMesh, type HousePart, type HouseSlot } from './HouseMesh';
import { buildInterior, type NotedOpenings } from './interior/buildInterior';
import { findEaves } from './eaves';
import { stopwatch } from './stopwatch';
import { lighterHouse, type PieceCache } from './lighterHouse';
import { boundsOf, type OpenPart } from './meshPieces';
import { normalizeHouseRecipe, type HouseRecipe, type HouseRecipeInput } from './HouseRecipe';

export interface GenerateHouseOptions {
  /** Keep every wall, roof, door and window as a part of its own, to pick or paint them. More draw calls. */
  readonly components?: boolean;
  readonly level?: HouseLevel;
  /**
   * Build it to be walked into: doors stand open, windows are holes with glass in them, and the rooms behind are floored,
   * furnished and lit. Only the `near` level has an inside.
   */
  readonly interior?: boolean;
  readonly bake?: 'legacy' | 'visible' | 'transport';
}

interface KernelPart {
  readonly relief?: HousePart['relief'];
  readonly geometry: BufferGeometry;
  readonly material: { readonly userData: { readonly workshopSlot: HouseSlot } };
  readonly component?: { readonly id: string };
  readonly materialRegion?: { readonly id: string; readonly label: string; readonly family: string; readonly presetId?: string | null };
}

interface KernelComponent {
  readonly id: string;
  readonly key: string;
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

function kernelParts(recipe: HouseRecipe, components: boolean, interior: boolean): { built: KernelParts; noted: NotedOpenings; fires: readonly HouseFire[] } {
  const build = (): KernelParts => withGeometryOnly(() =>
    createProceduralWorkshopComponentParts(recipe, { separateRegions: components })) as unknown as KernelParts;
  const { result, openings, flues, fires } = (interior ? withOpenHouse : withShutHouse)(build);
  return { built: result, noted: { openings, flues } as unknown as NotedOpenings, fires: fires as unknown as readonly HouseFire[] };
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
    ...(part.relief ? { relief: part.relief } : {}),
    slot: material.userData.workshopSlot,
    preset: region?.presetId ?? null,
    region: region ? { id: region.id, label: region.label, family: region.family } : null,
    component: part.component?.id ?? null
  };
}

interface OpenHouse {
  readonly pieces: PieceCache;
  readonly parts: readonly OpenPart[];
  readonly components: readonly KernelComponent[];
  readonly noted: NotedOpenings;
  readonly fires: readonly HouseFire[];
  readonly stones: number;
  readonly steps: Readonly<Record<string, number>>;
}

const CASTLES: ReadonlySet<HouseRecipe['archetype']> = new Set(['wall', 'tower', 'square-tower', 'gatehouse', 'manor']);
/** Whether it can be built as plain walls. Free-form designs, houses and wings built on are laid by other generators. */
const hasShell = ({ archetype, composition, edits }: HouseRecipe): boolean =>
  CASTLES.has(archetype) && composition.primitives.length === 0 && !edits?.extensions?.length;

/** What nobody makes out on a castle that far away. */
const SHELL_DROPPED: ReadonlySet<HouseSlot> = new Set(['metal', 'foliage', 'glow']);

function buildShell(recipe: HouseRecipe): OpenHouse {
  const house = withShell(true, () => build(recipe, true, false));
  return { ...house, parts: house.parts.filter(({ slot }) => !SHELL_DROPPED.has(slot)) };
}

/** Everything but shade and levels. The middle and the far level start from the same plain house. */
function build(recipe: HouseRecipe, plain: boolean, components: boolean, interior = false): OpenHouse {
  const watch = stopwatch();
  const { built, noted, fires } = withDistanceBake(plain && craft.bake.enabled, () =>
    kernelParts(plain ? normalizeHouseRecipe({ ...recipe, detail: 1, ivy: false }) : recipe, components, interior));
  watch.lap('shape');
  const parts = built.map(packPart).filter(({ indices }) => indices.length > 0);
  watch.lap('weld');
  if (parts.length === 0) throw new Error('This recipe builds nothing.');
  return { pieces: new Map(), parts, components: built.components, noted, fires, stones: built.stats.stones, steps: watch.steps };
}

function finish(recipe: HouseRecipe, house: OpenHouse, level: HouseLevel, interior = false, bake: import('./houseMessages').Bake = 'legacy'): HouseMesh {
  const watch = stopwatch();
  const plainWalls = level === 'shell' && hasShell(recipe);
  const shell = isFullLevel(level) || plainWalls ? house.parts : lighterHouse(house.parts, recipe, level === 'shell' ? 'far' : level, house.pieces);
  if (!isFullLevel(level)) watch.lap('lighten');
  const furnished = interior ? buildInterior(recipe, shell, boundsOf(shell), house.noted, watch.lap, bake) : null;
  const open = furnished?.parts ?? shell;
  // A face as large as a wall has no place for shade but its corners, and one dark corner would darken all of it.
  const occlusion = plainWalls ? open.map(({ positions }) => new Uint8Array(positions.length / 3).fill(255)) : bakeOcclusion(open);
  watch.lap('occlusion');
  const parts = open.map((part, index): HousePart => ({ ...part, occlusion: occlusion[index] as Uint8Array, room: furnished?.light?.[index] ?? null }));
  const eaves = level === 'far' || level === 'shell' ? new Float32Array() : findEaves(shell, house.noted.flues);
  watch.lap('eaves');
  const steps = { ...house.steps, ...watch.steps };
  return {
    level,
    parts,
    components: house.components.map((component): HouseComponent => ({
      id: component.id,
      key: component.key,
      label: component.label,
      kind: component.kind,
      parent: component.parentId,
      pivot: component.pivot,
      yaw: component.frameYaw
    })),
    bounds: boundsOf(shell),
    ...(furnished?.transport ? { transport: furnished.transport } : {}),
    interior: furnished?.interior ?? null,
    chimneys: house.noted.flues.map(([x, z, top]) => [x, top, z] as const),
    fires: house.fires,
    eaves,
    stats: {
      triangles: parts.reduce((sum, { indices }) => sum + indices.length / 3, 0),
      vertices: parts.reduce((sum, { positions }) => sum + positions.length / 3, 0),
      bytes: meshBytes({ parts, eaves, transport: furnished?.transport }),
      stones: house.stones,
      buildMs: Object.values(steps).reduce((sum, ms) => sum + ms, 0),
      steps
    }
  };
}

/**
 * Builds one house. Takes from a few milliseconds for a lamp to a second or two for a large inn,
 * so in a page prefer `createHouseBuilder`, which does this in a worker.
 */
export function generateHouse(input: HouseRecipeInput, options: GenerateHouseOptions = {}): HouseMesh {
  const { level = 'near', components = false, interior = false } = options;
  const [mesh] = generateHouseLevels(input, [level], components, interior, options.bake);
  return mesh as HouseMesh;
}

/** The same house at several levels of detail, in the order asked for. Quicker than one call for each. */
export function generateHouseLevels(
  input: HouseRecipeInput,
  levels: readonly HouseLevel[] = ['near', 'middle', 'far'],
  components = false,
  interior = false,
  bake: import('./houseMessages').Bake = 'legacy'
): HouseMesh[] {
  const recipe = normalizeHouseRecipe(input);
  let plain: OpenHouse | undefined;
  return levels.map((level) => {
    if (level === 'near') return finish(recipe, build(recipe, false, components, interior), level, interior, bake);
    if (level === 'street') return finish(recipe, withStreetDetail(() => build(recipe, false, components)), level);
    if (level === 'shell' && hasShell(recipe)) return finish(recipe, buildShell(recipe), level);
    plain ??= build(recipe, true, false);
    return finish(recipe, plain, level);
  });
}
