import { HOUSE_STEP } from '../walkStep';
import type { HouseWalkMap } from '../walkMap';
import type { HouseWay } from './HouseInterior';

/** A foot this far from a way's own height is not on it: it is under the ladder, or walks over it. */
const ON_WAY = 0.95;
/** Metres beside a ladder within which a climber is held on it. */
const RAIL = 0.35;

interface Spot {
  readonly way: HouseWay;
  readonly height: number;
  /** Metres to the side of its middle, and which way that is. */
  readonly aside: number;
  readonly side: readonly [number, number];
}

function onWay(way: HouseWay, x: number, z: number, foot: number, over: number): Spot | null {
  const { from, to, width } = way;
  const [ax, az] = [to[0] - from[0], to[2] - from[2]];
  const length = Math.hypot(ax, az);
  const [ux, uz] = [ax / length, az / length];
  const along = (x - from[0]) * ux + (z - from[2]) * uz;
  const aside = (x - from[0]) * -uz + (z - from[2]) * ux;
  if (along < 0 || along > length || Math.abs(aside) > width / 2 + over) return null;
  const height = from[1] + (to[1] - from[1]) * (along / length);
  return Math.abs(height - foot) > ON_WAY ? null : { way, height, aside, side: [-uz, ux] };
}

/** A walk map with ways that lead through it: a doorway, a flight of steps, a ladder. Nothing stops a body that is on one. */
export function withHouseWays(walk: HouseWalkMap, ways: readonly HouseWay[]): HouseWalkMap {
  if (ways.length === 0) return walk;
  const find = (x: number, z: number, foot: number, over = 0): Spot | null => {
    let best: Spot | null = null;
    for (const way of ways) {
      const spot = onWay(way, x, z, foot, over);
      if (spot && (!best || Math.abs(spot.height - foot) < Math.abs(best.height - foot))) best = spot;
    }
    return best;
  };
  return {
    bytes: walk.bytes,
    blocks: walk.blocks,
    ceilingOver: walk.ceilingOver,
    floorUnder: (x, z, top) => find(x, z, top - HOUSE_STEP)?.height ?? walk.floorUnder(x, z, top),
    keepOut(x, z, foot, radius) {
      if (find(x, z, foot)) return [x, z];
      const beside = find(x, z, foot, RAIL);
      // Nobody steps off the side of a ladder.
      if (beside && foot > (walk.floorUnder(x, z, foot + 0.1) ?? 0) + 0.6) {
        const back = Math.abs(beside.aside) - beside.way.width / 2 + 0.01;
        const turn = -Math.sign(beside.aside) * back;
        return [x + beside.side[0] * turn, z + beside.side[1] * turn];
      }
      return walk.keepOut(x, z, foot, radius);
    }
  };
}
