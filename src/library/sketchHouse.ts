import type { BufferGeometry } from 'three';
import { sketchVillageHouse } from '../kernel/workshop/village/HouseGenerator.js';
import { sketchBody } from '../kernel/workshop/village/BuiltBodies.js';
import { withGeometryOnly } from '../kernel/workshop/WorkshopGeometryMode.js';
import { manorFront } from './extend/hosts';
import type { HouseBounds } from './HouseMesh';
import type { HouseRecipe } from './HouseRecipe';
import { sketchShapes } from './sketchShapes';

export type SketchSlot = 'wall' | 'roof' | 'opening' | 'detail';

/** The masses of a house, to show while its size is still being dragged. */
export interface HouseSketch {
  /** Triangles without an index, nine numbers each. */
  readonly parts: readonly { readonly slot: SketchSlot; readonly positions: Float32Array }[];
  readonly bounds: HouseBounds;
  /** The middle of its highest ridge. */
  readonly ridge: readonly [number, number, number];
}

/** How much lower than its ends an old ridge may lie, metres. */
const SAG = 0.2;
const SLOTS: Readonly<Record<string, SketchSlot>> = { stone: 'wall', mortar: 'wall', roof: 'roof', recess: 'opening' };

function triangles(geometries: readonly BufferGeometry[]): Float32Array {
  const flat = geometries.map((geometry) => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    return plain.getAttribute('position').array as Float32Array;
  });
  const result = new Float32Array(flat.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const positions of flat) {
    result.set(positions, at);
    at += positions.length;
  }
  return result;
}

/** The middle between everything of a roof that is nearly as high as its top. */
function ridgeOf(positions: Float32Array | undefined): [number, number, number] | null {
  if (!positions) return null;
  let top = -Infinity;
  for (let index = 1; index < positions.length; index += 3) top = Math.max(top, positions[index] as number);
  const [low, high] = [[Infinity, Infinity], [-Infinity, -Infinity]] as [[number, number], [number, number]];
  for (let index = 0; index < positions.length; index += 3) {
    if ((positions[index + 1] as number) < top - SAG) continue;
    [positions[index] as number, positions[index + 2] as number].forEach((value, axis) => {
      low[axis as 0 | 1] = Math.min(low[axis as 0 | 1], value);
      high[axis as 0 | 1] = Math.max(high[axis as 0 | 1], value);
    });
  }
  return [(low[0] + high[0]) / 2, top, (low[1] + high[1]) / 2];
}

type SketchPart = HouseSketch['parts'][number];

/** Null for a building that has no sketch: gates, walls and props, and towers and manors that nothing was built on to. */
export function sketchHouse(recipe: HouseRecipe): HouseSketch | null {
  if (recipe.composition.primitives.length > 0) {
    const shapes = sketchShapes(recipe);
    return shapes && assembled([...shapes].map(([slot, positions]) => ({ slot, positions: Float32Array.from(positions) })));
  }
  if (recipe.archetype === 'house') return assembled(villageParts(recipe));
  // A tower or a manor is sketched for what was built on to it.
  return recipe.edits?.extensions.length ? assembled(villageParts(recipe)) : null;
}

function villageParts(recipe: HouseRecipe): SketchPart[] {
  const sets = withGeometryOnly(() => (recipe.archetype === 'house' ? sketchVillageHouse(recipe) : sketchBody(recipe, manorFront(recipe)))) as unknown as Record<string, BufferGeometry[]>;
  const slots = new Map<SketchSlot, BufferGeometry[]>();
  for (const [set, geometries] of Object.entries(sets)) {
    if (geometries.length === 0) continue;
    const slot = SLOTS[set] ?? 'detail';
    slots.set(slot, [...(slots.get(slot) ?? []), ...geometries]);
  }
  return [...slots].map(([slot, geometries]) => ({ slot, positions: triangles(geometries) }));
}

function assembled(parts: readonly SketchPart[]): HouseSketch {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of parts) {
    for (let index = 0; index < positions.length; index += 1) {
      const axis = (index % 3) as 0 | 1 | 2;
      min[axis] = Math.min(min[axis], positions[index] as number);
      max[axis] = Math.max(max[axis], positions[index] as number);
    }
  }
  return { parts, bounds: { min, max }, ridge: ridgeOf(parts.find(({ slot }) => slot === 'roof')?.positions) ?? [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2] };
}
