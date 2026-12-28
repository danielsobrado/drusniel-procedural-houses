import { planRegisteredShape, shapeCapability } from '../kernel/workshop/shapes/ShapeRegistry.js';
import { createShapeRoofHeightField } from '../kernel/workshop/shapes/ShapeRoofHeight.js';
import { createShapeRoofSurface } from '../kernel/workshop/shapes/ShapeRoofSurface.js';
import { createShapeWallSurface } from '../kernel/workshop/shapes/ShapeWallSurface.js';
import { outOfHost, volumesOf, type Volume } from './extend/hosts';
import type { HouseRecipe } from './HouseRecipe';
import type { SketchSlot } from './sketchHouse';

type Point = readonly [number, number, number];

interface Plan { readonly primitive: Volume; readonly boundary: readonly (readonly [number, number])[]; readonly curve: { readonly closed: boolean; readonly samples: readonly { readonly distance: number }[] } }
interface WallSurface { point(distance: number, y: number, offset: number): Point; ceiling(distance: number): number; readonly length: number }
interface RoofField {
  readonly depthAxis: boolean;
  readonly alongHalf: number;
  readonly acrossHalf: number;
  readonly highEdge?: number;
  heightAt(x: number, z: number): number;
}
interface RoofSurface { readonly outline: readonly Point[]; heightAt(x: number, z: number): number }

/** Metres between two corners of a wall under a gable. */
const STEP = 0.7;
const ACROSS = 6;

/** Triangles by what they are made of, nine numbers each. */
export type SketchParts = Map<SketchSlot, number[]>;

class Clay {
  public readonly parts: SketchParts = new Map();

  /** A flat piece seen from both sides, so that no turn of a wall can hide it. */
  public quad(slot: SketchSlot, a: Point, b: Point, c: Point, d: Point): void {
    let list = this.parts.get(slot);
    if (!list) this.parts.set(slot, list = []);
    list.push(...a, ...b, ...c, ...a, ...c, ...d, ...c, ...b, ...a, ...d, ...c, ...a);
  }
}

/** Where a wall is cut: at its own corners, and often enough to follow the roof over it. */
function cuts({ curve }: Plan, length: number): number[] {
  const corners = [...new Set([...curve.samples.map(({ distance }) => distance), 0, length])].sort((a, b) => a - b);
  return corners.flatMap((from, index) => {
    const to = corners[index + 1];
    if (to === undefined) return [from];
    const count = Math.max(1, Math.ceil((to - from) / STEP));
    return Array.from({ length: count }, (_, part) => from + ((to - from) * part) / count);
  });
}

function sketchWalls(clay: Clay, plan: Plan, slot: SketchSlot): void {
  const { primitive } = plan;
  const surface = createShapeWallSurface(plan as never) as unknown as WallSurface;
  const half = primitive.thickness / 2;
  const line = cuts(plan, surface.length).map((distance) => ({ distance, top: surface.ceiling(distance) }));
  const closed = primitive.kind === 'curved-volume';
  for (const [index, from] of line.entries()) {
    const to = line[index + 1];
    if (!to) continue;
    const [a, b, c, d] = [surface.point(from.distance, 0, half), surface.point(to.distance, 0, half), surface.point(to.distance, to.top, half), surface.point(from.distance, from.top, half)];
    clay.quad(slot, a, b, c, d);
    if (closed) continue;
    const [e, f, g, h] = [surface.point(from.distance, 0, -half), surface.point(to.distance, 0, -half), surface.point(to.distance, to.top, -half), surface.point(from.distance, from.top, -half)];
    clay.quad(slot, e, f, g, h);
    clay.quad(slot, d, c, g, h);
    if (index === 0) clay.quad(slot, a, d, h, e);
    if (index === line.length - 2) clay.quad(slot, b, c, g, f);
  }
  for (const { at, bottom, width, height } of primitive.openings ?? []) {
    const [left, right] = [at * surface.length - width / 2, at * surface.length + width / 2];
    const out = half + 0.04;
    clay.quad('opening', surface.point(left, bottom, out), surface.point(right, bottom, out), surface.point(right, bottom + height, out), surface.point(left, bottom + height, out));
  }
}

/** What a volume stands on, or its roof when it has no walls. */
function sketchPosts(clay: Clay, volume: Volume): void {
  const top = volume.elevation > 0.05 ? volume.elevation : volume.height;
  const at = ([x, z]: readonly number[], dx: number, y: number, dz = 0): Point => {
    const [wx, wz] = outOfHost({ at: volume.position, turn: volume.rotation }, x! + dx, z! + dz);
    return [wx, y, wz];
  };
  for (const foot of volume.posts!.feet) {
    clay.quad('wall', at(foot, -0.1, 0), at(foot, 0.1, 0), at(foot, 0.1, top), at(foot, -0.1, top));
    clay.quad('wall', at(foot, 0, 0, -0.1), at(foot, 0, 0, 0.1), at(foot, 0, top, 0.1), at(foot, 0, top, -0.1));
  }
  for (const [ax, az, bx, bz] of volume.posts!.beams) clay.quad('wall', at([ax!, az!], 0, top - 0.2), at([bx!, bz!], 0, top - 0.2), at([bx!, bz!], 0, top), at([ax!, az!], 0, top));
}

/** A roof over a rectangle, cut along its ridge and across its slopes. */
function sketchPitched(clay: Clay, { position, rotation, thickness, roof }: Volume, field: RoofField): void {
  const [cos, sin] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)];
  const reach = thickness / 2 + roof.overhang;
  const [along, across] = [field.alongHalf + reach, field.acrossHalf + reach];
  const low = field.highEdge ?? -across;
  const point = (u: number, v: number): Point => {
    const [x, z] = field.depthAxis ? [v, u] : [u, v];
    const [wx, wz] = [position[0] + x * cos - z * sin, position[1] + x * sin + z * cos];
    return [wx, field.heightAt(wx, wz) + 0.05, wz];
  };
  // A hip begins where the slopes of its ends meet the ridge.
  const inner = Math.max(0, field.alongHalf - field.acrossHalf);
  const columns = [...new Set(roof.family === 'hip' ? [-along, -(along + inner) / 2, -inner, 0, inner, (along + inner) / 2, along] : [-along, -along / 2, 0, along / 2, along])];
  for (const [index, u] of columns.entries()) {
    const next = columns[index + 1];
    if (next === undefined) continue;
    for (let row = 0; row < ACROSS; row += 1) {
      const [v, w] = [low + ((across - low) * row) / ACROSS, low + ((across - low) * (row + 1)) / ACROSS];
      clay.quad('roof', point(u, v), point(next, v), point(next, w), point(u, w));
    }
  }
}

/** Any other roof, in rings from its edge to its middle. */
function sketchRound(clay: Clay, plan: Plan): void {
  const surface = createShapeRoofSurface(plan as never) as unknown as RoofSurface;
  const { outline } = surface;
  const [x, z] = plan.primitive.position;
  const ring = (point: Point, share: number): Point => {
    const [u, v] = [point[0] + (x - point[0]) * share, point[2] + (z - point[2]) * share];
    return [u, share === 0 ? point[1] : surface.heightAt(u, v), v];
  };
  for (const [index, a] of outline.entries()) {
    const b = outline[(index + 1) % outline.length] as Point;
    for (let step = 0; step < 4; step += 1) clay.quad('roof', ring(a, step / 4), ring(b, step / 4), ring(b, Math.min(0.999, (step + 1) / 4)), ring(a, Math.min(0.999, (step + 1) / 4)));
  }
}

/** A path on the ground. Stairs and bridges are left out. */
function sketchPath(clay: Clay, { primitive, boundary }: Plan): void {
  const { width = 0, rise = 0 } = primitive as unknown as { width?: number; rise?: number };
  if (rise !== 0 || width === 0 || primitive.elevation > 0.3) return;
  const y = primitive.elevation + 0.08;
  for (const [index, [ax, az]] of boundary.entries()) {
    const next = boundary[index + 1];
    if (!next) continue;
    const [bx, bz] = next;
    const long = Math.hypot(bx - ax, bz - az) || 1;
    const [nx, nz] = [((az - bz) / long) * (width / 2), ((bx - ax) / long) * (width / 2)];
    clay.quad('detail', [ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz]);
  }
}

/** Sketches of single volumes that are kept. A castle has some twenty; while one is pulled the others are the same. */
const KEPT = 60;
const kept = new Map<string, SketchParts>();

function sketchVolume(volume: Volume): SketchParts {
  const clay = new Clay();
  // What stands about has no mass of its own to pull.
  if ((volume.kind as string) === 'fittings') return clay.parts;
  const plan = planRegisteredShape(volume as never) as unknown as Plan;
  if (volume.kind === 'traversal') {
    sketchPath(clay, plan);
    return clay.parts;
  }
  if (volume.posts) sketchPosts(clay, volume);
  if (!volume.posts || volume.elevation > 0.05) sketchWalls(clay, plan, volume.kind === 'curved-wall' ? 'detail' : 'wall');
  if (volume.kind !== 'curved-volume' || !volume.roof) return clay.parts;
  const field = createShapeRoofHeightField(volume as never) as unknown as RoofField | null;
  if (field) sketchPitched(clay, volume, field);
  else sketchRound(clay, plan);
  return clay.parts;
}

/** A sketch hangs on nothing but its volume, so the same volume has the same one. */
function sketchOf(volume: Volume): SketchParts {
  const key = JSON.stringify(volume);
  const parts = kept.get(key) ?? sketchVolume(volume);
  // The ones used last stay.
  kept.delete(key);
  kept.set(key, parts);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value as string);
  return parts;
}

/** The masses of a house of several volumes. Null when one of them is of an old kind that has no plan. */
export function sketchShapes(recipe: HouseRecipe): SketchParts | null {
  const volumes = volumesOf(recipe);
  if (!volumes.every(({ kind }) => shapeCapability(kind))) return null;
  const parts: SketchParts = new Map();
  for (const volume of volumes) {
    for (const [slot, positions] of sketchOf(volume)) {
      const all = parts.get(slot) ?? [];
      for (const position of positions) all.push(position);
      parts.set(slot, all);
    }
  }
  return parts.size > 0 ? parts : null;
}
