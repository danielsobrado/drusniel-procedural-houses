import type { HouseWalkMap } from '../walkMap';
import type { RoomPlan } from './RoomPlan';

const STEP = 0.45;
/** Metres over a floor from which a ceiling is looked for. */
const ABOVE_HEAD = 1.7;

/** What covers a room, tried all over it. */
function covers(room: RoomPlan, walk: HouseWalkMap): number[] {
  const [x0, z0, x1, z1] = room.bounds;
  const found: number[] = [];
  for (let x = x0 + 0.2; x < x1; x += STEP) for (let z = z0 + 0.2; z < z1; z += STEP) if (room.has(x, z)) found.push(walk.ceilingOver(x, z, room.floor + ABOVE_HEAD) ?? Infinity);
  return found;
}

/** Whether the ceiling is level, not the underside of a roof. */
export function hasLevelCeiling(room: RoomPlan, walk: HouseWalkMap): boolean {
  const all = covers(room, walk);
  return all.filter((height) => Math.abs(height - room.ceiling) < 0.08).length > all.length * 0.85;
}

/** The highest place of a room: its ceiling, or the ridge where it lies right under the roof. */
export function ridgeOver(room: RoomPlan, walk: HouseWalkMap): number {
  return hasLevelCeiling(room, walk) ? room.ceiling : Math.max(room.ceiling, ...covers(room, walk).filter(Number.isFinite));
}
