import {
  editableParts, houseSizeLimits, JOINS, resizedHouse, sketchHouse, type HouseBounds, type HouseDimension, type HouseRecipe,
  type EditablePart, type PartGrip, type PartMove, type PartRing, type PartStop, type PartTurn
} from '../library/index';
import { isFreeForm, plainRecipe, recipeOf, type Project } from './Project';

export type { PartRing } from '../library/index';
export type SizeId = HouseDimension;
type Triple = readonly [number, number, number];

/** A grip on the stage that changes one size. */
export interface SizeHandle {
  /** A size of the whole house, or a measure of one of its parts. */
  readonly id: SizeId | PartGrip['measure'];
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
  /** Set when it belongs to a part of the house. */
  readonly grip: PartGrip | null;
  /** Where the pulled side stands: its corners in turn. */
  readonly outline: readonly Triple[];
}

/** An edge of a frame, from corner to corner. */
export type Edge = readonly [Triple, Triple];

/** The whole house, among the parts to choose from. */
export const WHOLE = 'house';

export interface SizeHandles {
  readonly handles: readonly SizeHandle[];
  /** The edges of what the grips belong to. */
  readonly frame: readonly Edge[];
  /** Rings that make a round part wider, and how it goes over the ground. */
  readonly rings: readonly PartRing[];
  readonly move: PartMove | null;
  readonly turn: PartTurn | null;
  /** Why there is nothing to pull. */
  readonly reason: string | null;
}

/** A finished building, to judge from how large it would be at another size. */
export interface Finished {
  readonly recipe: HouseRecipe;
  readonly bounds: HouseBounds;
}

const NONE = (reason: string): SizeHandles => ({ handles: [], frame: [], rings: [], move: null, turn: null, reason });
const AXES = { width: 0, height: 1, depth: 2, roofPitch: 1 } as const;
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

/** Corners round the end of a box that lies along an axis. */
function endOf({ min, max }: HouseBounds, axis: 0 | 1 | 2, end: number): Triple[] {
  const [u, v] = [(axis + 1) % 3, (axis + 2) % 3] as [0 | 1 | 2, 0 | 1 | 2];
  return [[min[u], min[v]], [max[u], min[v]], [max[u], max[v]], [min[u], max[v]]].map(([a, b]) => {
    const corner: [number, number, number] = [0, 0, 0];
    corner[axis] = end;
    corner[u] = a as number;
    corner[v] = b as number;
    return corner;
  });
}

/** The twelve edges of a box. */
function boxFrame({ min, max }: HouseBounds): Edge[] {
  const [low, high] = [endOf({ min, max }, 1, Math.max(0.03, min[1])), endOf({ min, max }, 1, max[1])];
  return [0, 1, 2, 3].flatMap((index) => [[low[index]!, low[(index + 1) % 4]!], [high[index]!, high[(index + 1) % 4]!], [low[index]!, high[index]!]] as const);
}

/** The parts of the house of a project that have grips of their own, and why there are none. */
export function partsOf(project: Project): { readonly parts: readonly EditablePart[]; readonly reason: string | null } {
  return editableParts(plainRecipe(project), project.edits);
}

function partHandles({ grips, outline }: EditablePart): SizeHandle[] {
  return grips.map((grip) => ({
    id: grip.measure, label: grip.label, unit: 'm', value: grip.value, limits: grip.limits, step: 0.1, at: grip.at, axis: grip.axis, rate: grip.rate ?? 1, grip,
    outline: grip.measure === 'ridge' ? outline.map(([x, , z]) => [x, grip.at[1], z] as const) : outline
  }));
}

/** What can be pulled on a part of the house of a project, or on the whole of it, and where. */
export function sizeHandles(project: Project, finished: Finished, part: string = WHOLE): SizeHandles {
  if (part !== WHOLE || isFreeForm(project)) {
    const { parts, reason } = partsOf(project);
    const chosen = parts.find(({ id }) => id === part) ?? (isFreeForm(project) ? parts[0] : undefined);
    if (chosen) return { handles: partHandles(chosen), frame: chosen.frame, rings: chosen.rings ?? [], move: chosen.move ?? null, turn: chosen.turn ?? null, reason: null };
    if (isFreeForm(project)) return NONE(`${reason ?? 'This design has no walls to pull.'} Its roofs can change under Shape.`);
  }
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
      id, step, value, limits: limits[id], rate: Math.max(LEAST_RATE, rate), ...places[id], grip: null, outline: endOf(room, AXES[id], places[id].at[AXES[id]]),
      label: isHouse ? LABELS[id] : id === 'depth' ? 'Thickness' : id === 'height' ? 'Height' : LABELS[id],
      unit: id === 'roofPitch' ? '°' : !isHouse && id === 'depth' ? '×' : 'm'
    };
  });
  return { handles, frame: boxFrame(room), rings: [], move: null, turn: null, reason: null };
}

/** The value a grip stands at after it was pulled so many metres along its axis. With `joins` it is taken to what it nearly meets. */
export function pulledTo({ value, limits, step, rate, grip }: SizeHandle, metres: number, joins = false): number {
  const asked = value + metres / rate;
  const [nearest] = joins ? [...grip?.stops ?? []].sort((a, b) => Math.abs(a.value - asked) - Math.abs(b.value - asked)) : [];
  return nearest && Math.abs(nearest.value - asked) <= JOINS ? nearest.value : clamp(snapped(asked, step), limits);
}

/** What a grip meets at a value, or null. */
export const jointAt = ({ grip }: SizeHandle, value: number): PartStop | null => grip?.stops.find((stop) => Math.abs(stop.value - value) < 1e-6) ?? null;

export function withSize(project: Project, id: SizeId, value: number): Project {
  return { ...project, changes: { ...project.changes, ...resizedHouse(recipeOf(project), { [id]: value }) } };
}

/** A project after a grip was pulled to a value: how far it came, and what stopped it. */
export interface PulledProject {
  readonly project: Project;
  readonly value: number;
  readonly conflict: string | null;
}

export function pullHandle(project: Project, { id, grip }: SizeHandle, value: number): PulledProject {
  if (!grip) return { project: withSize(project, id as SizeId, value), value, conflict: null };
  const pulled = grip.pull(value);
  return { project: { ...project, edits: pulled.edits }, value: pulled.value, conflict: pulled.conflict };
}

/** What the label at a grip says: the size, and why it goes no further. */
export function sizeText(handle: SizeHandle, value: number, conflict: string | null = null): string {
  const { label, unit, limits: [low, high] } = handle;
  const joint = jointAt(handle, value);
  const end = joint && !conflict ? ` · ${joint.label}` : conflict ? ` · ${conflict.replace(/\.$/u, '')}` : value <= low ? ' · the least' : value >= high ? ' · the most' : '';
  return `${label} ${value.toFixed(unit === '°' ? 0 : 1)}${unit === '°' ? '' : ' '}${unit}${end}`;
}
