import type { HouseBounds } from '../HouseMesh';
import type { HouseWalkMap } from '../walkMap';
import { HOUSE_STEP } from '../walkStep';
import type { HouseRoomOpening, HouseWay } from './HouseInterior';
import { withHouseWays } from './houseWays';
import { Reach } from './reach';
import { insideOf, type RoomPlan } from './RoomPlan';

const BODY = 0.27;
/** Up to this rise a door gets steps before it; above, a room is reached by a ladder from below if there is one. */
const STEPS_RISE = 1.9;
const STEEPEST_STEPS = 1.15;
const FARTHEST = 7;
const LADDER = { width: 0.62, lean: 0.3, longest: 1.25, highest: 13, clear: 0.42 };
const TRIES = 500;

export interface ConnectedRooms {
  /** The rooms somebody can get into, all of them. */
  readonly rooms: readonly RoomPlan[];
  readonly ways: readonly HouseWay[];
}

const doorsOf = (room: RoomPlan): HouseRoomOpening[] => room.openings.filter(({ kind, height }) => kind !== 'window' && height > 1.2);

/** Whether one walks straight in from level ground, which is quickly found out and true of most houses. */
function straightIn(room: RoomPlan, walk: HouseWalkMap, bounds: HouseBounds): boolean {
  return doorsOf(room).some((door) => {
    let foot = 0;
    for (let out = FARTHEST; out >= -0.7; out -= 0.12) {
      const x = door.centre[0] + door.normal[0] * out;
      const z = door.centre[2] + door.normal[1] * out;
      if (x < bounds.min[0] - 1 || z < bounds.min[2] - 1 || x > bounds.max[0] + 1 || z > bounds.max[2] + 1) continue;
      foot = Math.max(0, walk.floorUnder(x, z, foot + HOUSE_STEP) ?? 0);
      const [kx, kz] = walk.keepOut(x, z, foot, BODY);
      if (Math.hypot(kx - x, kz - z) > 0.05) return false;
    }
    return Math.abs(foot - room.floor) < 0.35;
  });
}

/** A clear way through a door, down to the nearest place somebody can stand on. */
function throughDoor(room: RoomPlan, reach: Reach, most: number): HouseWay | null {
  let best: HouseWay | null = null;
  let shortest = Infinity;
  for (const door of doorsOf(room)) {
    const [x, z] = insideOf(door, 0.7);
    if (!room.has(x, z)) continue;
    for (let out = door.depth / 2 + 0.35; out < FARTHEST; out += 0.12) {
      const [px, pz] = [door.centre[0] + door.normal[0] * out, door.centre[2] + door.normal[1] * out];
      const foot = reach.at(px, pz).filter((level) => Math.abs(room.floor - level) <= Math.min(most, Math.max(0.5, (out + 0.6) * STEEPEST_STEPS))).sort((a, b) => b - a)[0];
      if (foot === undefined) continue;
      if (out < shortest) {
        shortest = out;
        best = {
          kind: Math.abs(room.floor - foot) > 0.62 ? 'steps' : 'door', from: [px, foot, pz], to: [x, room.floor, z],
          width: Math.max(0.5, Math.min(1.4, door.width - 0.35))
        };
      }
      break;
    }
  }
  return best;
}

function clearRound(room: RoomPlan, x: number, z: number, radius: number): boolean {
  if (!room.has(x, z)) return false;
  for (let k = 0; k < 8; k += 1) if (!room.has(x + Math.cos(k * 0.785) * radius, z + Math.sin(k * 0.785) * radius)) return false;
  return true;
}

/** A ladder between two rooms that lie over each other, away from the doors. */
function ladderTo(room: RoomPlan, others: readonly RoomPlan[], random: () => number): HouseWay | null {
  let best: HouseWay | null = null;
  let most = -Infinity;
  for (const other of others) {
    const rise = Math.abs(room.floor - other.floor);
    if (rise < 0.4 || rise > LADDER.highest) continue;
    const [low, high] = room.floor > other.floor ? [other, room] : [room, other];
    const run = Math.min(LADDER.longest, Math.max(0.7, rise * LADDER.lean));
    const [x0, z0, x1, z1] = low.bounds;
    const door = doorsOf(low)[0];
    const yaw = door ? Math.atan2(door.normal[0], door.normal[1]) : 0;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const [x, z] = [x0 + random() * (x1 - x0), z0 + random() * (z1 - z0)];
      const turn = yaw + Math.floor(random() * 4) * (Math.PI / 2);
      const [tx, tz] = [x + Math.sin(turn) * run, z + Math.cos(turn) * run];
      if (!clearRound(low, x, z, LADDER.clear) || !clearRound(high, tx, tz, LADDER.clear)) continue;
      const gap = Math.min(3, ...[...low.openings, ...high.openings].map(({ centre }) => Math.min(Math.hypot(centre[0] - x, centre[2] - z), Math.hypot(centre[0] - tx, centre[2] - tz))));
      // A ladder leans in a corner, not in the middle of the floor.
      const walled = [1, -1].filter((side) => !low.has(x + Math.cos(turn) * side * 0.75, z - Math.sin(turn) * side * 0.75)).length;
      const score = gap + walled * 1.5 - rise * 0.4;
      if (score <= most) continue;
      most = score;
      best = { kind: 'ladder', from: [x, low.floor, z], to: [tx, high.floor, tz], width: LADDER.width };
    }
  }
  return best;
}

/** Finds which rooms cannot be entered on foot, and makes a way into each: a freed doorway, steps before it, or a ladder. */
export function connectRooms(plans: readonly RoomPlan[], walk: HouseWalkMap, bounds: HouseBounds, random: () => number): ConnectedRooms {
  if (plans.every((room) => straightIn(room, walk, bounds))) return { rooms: plans, ways: [] };
  const ways: HouseWay[] = [];
  const given = new Set<RoomPlan>();
  for (;;) {
    const reach = new Reach(withHouseWays(walk, ways), bounds, plans);
    const lost = plans.filter((room) => !reach.has(room));
    const inside = plans.filter((room) => reach.has(room));
    let found: HouseWay | null = null;
    for (const room of lost) {
      if (given.has(room)) continue;
      found = throughDoor(room, reach, STEPS_RISE) ?? ladderTo(room, inside, random);
      if (found) {
        given.add(room);
        break;
      }
    }
    // What has neither a door near the ground nor a room below gets a long flight of steps.
    if (!found) {
      for (const room of lost) {
        if (given.has(room)) continue;
        given.add(room);
        found = throughDoor(room, reach, FARTHEST);
        if (found) break;
      }
    }
    if (!found) return { rooms: inside, ways };
    ways.push(found);
  }
}
