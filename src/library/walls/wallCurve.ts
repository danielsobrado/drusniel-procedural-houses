import { closestPointOnCubicBezierPath, findCubicBezierSelfIntersections, sampleCubicBezierPath } from '../../kernel/construction/curve/CubicBezierPath.js';
import { createCurveArcTable } from '../../kernel/construction/masonry/CurveArcTable.js';
import { createWallTopProfile } from '../../kernel/construction/masonry/WallTopProfile.js';
import type { Wall, WallSpot } from './Wall';

export interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

interface CurveSample extends GroundPoint {
  readonly distance: number;
}

/** A wall's path measured along its length. */
export interface ArcTable {
  readonly totalLength: number;
  toArc(segmentId: string, arcFraction: number): number;
  fromArc(distance: number): WallSpot;
  arcFractionForParameter(segmentId: string, t: number): number;
  frameAt(distance: number): { readonly x: number; readonly z: number; readonly normalX: number; readonly normalZ: number };
}

const samples = new WeakMap<Wall['path'], { readonly points: readonly CurveSample[]; readonly totalDistance: number }>();
const tables = new WeakMap<Wall['path'], ArcTable>();

function sampled(path: Wall['path']): { readonly points: readonly CurveSample[]; readonly totalDistance: number } {
  let known = samples.get(path);
  if (!known) {
    known = sampleCubicBezierPath(path) as unknown as { points: CurveSample[]; totalDistance: number };
    samples.set(path, known);
  }
  return known;
}

export function arcTableOf({ path }: Pick<Wall, 'path'>): ArcTable {
  let table = tables.get(path);
  if (!table) {
    table = createCurveArcTable(sampled(path)) as unknown as ArcTable;
    tables.set(path, table);
  }
  return table;
}

/** The middle line of a wall as points close enough together to draw. */
export function wallLine({ path }: Pick<Wall, 'path'>): readonly GroundPoint[] {
  return sampled(path).points;
}

export function wallLength({ path }: Pick<Wall, 'path'>): number {
  return sampled(path).totalDistance;
}

export function wallCrossesItself({ path }: Pick<Wall, 'path'>): boolean {
  return findCubicBezierSelfIntersections(path).length > 0;
}

/** The spot of a wall that is nearest to a point on the ground. */
export function nearestOnWall(wall: Wall, point: GroundPoint): { readonly spot: WallSpot; readonly t: number; readonly along: number; readonly distance: number } {
  const table = arcTableOf(wall);
  const { segmentId, t, distance } = closestPointOnCubicBezierPath(wall.path, point) as unknown as { segmentId: string; t: number; distance: number };
  const arcFraction = table.arcFractionForParameter(segmentId, t);
  return { spot: { segmentId, arcFraction }, t, along: table.toArc(segmentId, arcFraction), distance };
}

/** A spot on the ground and the way across the wall there. */
export function pointOnWall(wall: Wall, { segmentId, arcFraction }: WallSpot): GroundPoint & { readonly normalX: number; readonly normalZ: number } {
  const table = arcTableOf(wall);
  const { x, z, normalX, normalZ } = table.frameAt(table.toArc(segmentId, arcFraction));
  return { x, z, normalX, normalZ };
}

/** How high the wall stands, `along` metres from its start. */
export function wallHeightAt(wall: Wall, along: number): number {
  return (createWallTopProfile(wall, arcTableOf(wall)) as unknown as { heightAt(distance: number): number }).heightAt(along);
}
