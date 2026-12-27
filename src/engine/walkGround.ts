import type { HouseWalkMap } from '../library/collision';

/** Something on the ground that a walker cannot go through, but may go into and onto. */
export interface Obstacle {
  readonly walk: HouseWalkMap;
  readonly x: number;
  /** Metres its ground lies above zero. */
  readonly y?: number;
  readonly z: number;
  readonly yaw: number;
  /** How far it lies from its origin. */
  readonly reach: number;
}

/** From the world into the frame of what stands there. */
export function intoFrame({ x: ox, z: oz, yaw }: Pick<Obstacle, 'x' | 'z' | 'yaw'>, x: number, z: number): [number, number] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return [(x - ox) * cos - (z - oz) * sin, (x - ox) * sin + (z - oz) * cos];
}

export function outOfFrame({ x: ox, z: oz, yaw }: Pick<Obstacle, 'x' | 'z' | 'yaw'>, x: number, z: number): [number, number] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return [ox + x * cos + z * sin, oz - x * sin + z * cos];
}

const near = ({ x: ox, z: oz, reach }: Obstacle, x: number, z: number, radius: number): boolean => Math.hypot(x - ox, z - oz) <= reach + radius;

/** Moves a body that stands at `foot` out of every wall near it. */
export function keepOut(obstacles: readonly Obstacle[], x: number, z: number, foot: number, radius: number): [number, number] {
  let at: [number, number] = [x, z];
  for (const obstacle of obstacles) {
    if (near(obstacle, ...at, radius)) at = outOfFrame(obstacle, ...obstacle.walk.keepOut(...intoFrame(obstacle, ...at), foot - (obstacle.y ?? 0), radius));
  }
  return at;
}

/** The highest floor at or below `top`; the `ground` is one. */
export function floorUnder(obstacles: readonly Obstacle[], x: number, z: number, top: number, ground = 0): number {
  return Math.max(ground, ...obstacles.map((obstacle) => {
    const { walk, y = 0 } = obstacle;
    const floor = near(obstacle, x, z, 0) ? walk.floorUnder(...intoFrame(obstacle, x, z), top - y) : null;
    return floor === null ? ground : floor + y;
  }));
}

export function ceilingOver(obstacles: readonly Obstacle[], x: number, z: number, bottom: number): number {
  return Math.min(Infinity, ...obstacles.map((obstacle) => {
    const { walk, y = 0 } = obstacle;
    return near(obstacle, x, z, 0) ? (walk.ceilingOver(...intoFrame(obstacle, x, z), bottom - y) ?? Infinity) + y : Infinity;
  }));
}
