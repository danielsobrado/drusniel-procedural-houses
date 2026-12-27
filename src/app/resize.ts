import { houseSizeLimits, resizedHouse, sketchHouse, type HouseBounds, type HouseDimension, type HouseRecipe } from '../library/index';
import { isFreeForm, recipeOf, type Project } from './Project';

export type SizeId = HouseDimension;
type Triple = readonly [number, number, number];

/** A grip on the stage that changes one size. */
export interface SizeHandle {
  readonly id: SizeId;
  readonly label: string;
  readonly unit: 'm' | '°' | '×';
  readonly value: number;
  readonly limits: readonly [number, number];
  readonly step: number;
  readonly at: Triple;
  /** The way it can be pulled. */
  readonly axis: Triple;
  /** Metres it travels for one unit of its value. */
  readonly rate: number;
}

export interface SizeHandles {
  readonly handles: readonly SizeHandle[];
  /** Why there is nothing to pull. */
  readonly reason: string | null;
}

/** A finished building, to judge from how large it would be at another size. */
export interface Finished {
  readonly recipe: HouseRecipe;
  readonly bounds: HouseBounds;
}

const NONE = (reason: string): SizeHandles => ({ handles: [], reason });
export const AXES = { width: 0, height: 1, depth: 2, roofPitch: 1 } as const;
const LABELS: Readonly<Record<SizeId, string>> = { width: 'Width', depth: 'Depth', height: 'Wall height', roofPitch: 'Roof pitch' };
/** Below this a grip would run away from the finger. */
const LEAST_RATE = 0.02;

/** The room a building will take. Houses are sketched; anything else grows with its numbers. */
export function roomOf(recipe: HouseRecipe, finished: Finished, sketch = sketchHouse(recipe)): HouseBounds {
  if (sketch) return sketch.bounds;
  const grown = (corner: Triple): Triple => {
    const { width, height, depth } = finished.recipe;
    return [corner[0] * (recipe.width / width), corner[1] * (recipe.height / height), corner[2] * (recipe.depth / depth)];
  };
  return { min: grown(finished.bounds.min), max: grown(finished.bounds.max) };
}

const clamp = (value: number, [low, high]: readonly [number, number]): number => Math.min(high, Math.max(low, value));
const snapped = (value: number, step: number): number => Number((Math.round(value / step) * step).toFixed(3));

/** What can be pulled on the house of a project, and where. */
export function sizeHandles(project: Project, finished: Finished): SizeHandles {
  if (isFreeForm(project)) return NONE('This design is made of several volumes, and its sizes are part of the design. Its roofs can change under Shape.');
  const recipe = recipeOf(project);
  const isHouse = recipe.archetype === 'house';
  const room = roomOf(recipe, finished);
  const [mx, mz] = [(room.min[0] + room.max[0]) / 2, (room.min[2] + room.max[2]) / 2];
  const waist = Math.min(1.1, room.max[1] / 2);
  const places: Readonly<Record<SizeId, { at: Triple; axis: Triple }>> = {
    width: { at: [room.max[0], waist, mz], axis: [1, 0, 0] },
    depth: { at: [mx, waist, room.max[2]], axis: [0, 0, 1] },
    height: { at: [room.min[0], isHouse ? recipe.height : room.max[1], room.max[2]], axis: [0, 1, 0] },
    roofPitch: { at: sketchHouse(recipe)?.ridge ?? [mx, room.max[1], mz], axis: [0, 1, 0] }
  };
  const limits = houseSizeLimits(recipe);
  const ids: readonly SizeId[] = isHouse ? ['width', 'depth', 'height', 'roofPitch'] : ['width', 'depth', 'height'];
  const handles = ids.map((id): SizeHandle => {
    const step = id === 'roofPitch' ? 1 : 0.1;
    const value = clamp(recipe[id], limits[id]);
    const reach = id === 'roofPitch' ? 3 : 0.5;
    const [less, more] = [clamp(value - reach, limits[id]), clamp(value + reach, limits[id])];
    const edge = (size: number): number => {
      const resized = recipeOf(withSize(project, id, size));
      return id === 'roofPitch' ? sketchHouse(resized)?.ridge[1] ?? 0 : roomOf(resized, finished).max[AXES[id]];
    };
    const rate = id === 'height' && isHouse ? 1 : more > less ? (edge(more) - edge(less)) / (more - less) : 0;
    return {
      id, step, value, limits: limits[id], rate: Math.max(LEAST_RATE, rate), ...places[id],
      label: isHouse ? LABELS[id] : id === 'depth' ? 'Thickness' : id === 'height' ? 'Height' : LABELS[id],
      unit: id === 'roofPitch' ? '°' : !isHouse && id === 'depth' ? '×' : 'm'
    };
  });
  return { handles, reason: null };
}

/** The value a grip stands at after it was pulled so many metres along its axis. */
export function pulledTo({ value, limits, step, rate }: SizeHandle, metres: number): number {
  return clamp(snapped(value + metres / rate, step), limits);
}

export function withSize(project: Project, id: SizeId, value: number): Project {
  return { ...project, changes: { ...project.changes, ...resizedHouse(recipeOf(project), { [id]: value }) } };
}

/** What the label at a grip says: the size, and why it goes no further. */
export function sizeText({ label, unit, limits: [low, high] }: SizeHandle, value: number): string {
  const end = value <= low ? ' · the least' : value >= high ? ' · the most' : '';
  return `${label} ${value.toFixed(unit === '°' ? 0 : 1)}${unit === '°' ? '' : ' '}${unit}${end}`;
}
