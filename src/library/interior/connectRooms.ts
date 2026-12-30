import type { HouseBounds } from '../HouseMesh';
import type { HouseWalkMap } from '../walkMap';
import { HOUSE_STEP } from '../walkStep';
import type { HouseRoomOpening, HouseWay } from './HouseInterior';
import { withHouseWays } from './houseWays';
import { Reach } from './reach';
import { insideOf, type RoomPlan } from './RoomPlan';

/** Wider than a body, so that a way in which is only just wide enough gets looked at. */
const ROOMY = 0.34;
const BODY = 0.27;
/** Up to this rise a door gets steps before it; above, a room is reached by a ladder from below if there is one. */
const STEPS_RISE = 1.9;
const STEEPEST_STEPS = 1.15;
const FARTHEST = 7;
/** Metres to the side of a door that a way may begin, where something covers half of it. */
const ASIDE = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1];
const LADDER = { width: 0.62, lean: 0.3, longest: 1.25, highest: 13, clear: 0.42 };
const TRIES = 500;

export interface ConnectedRooms {
  /** The rooms somebody can get into, all of them. */
  readonly rooms: readonly RoomPlan[];
  readonly ways: readonly HouseWay[];
  /** Places somebody goes through to get into the rooms, as x, foot and z: nothing may be put there. */
  readonly trodden: readonly (readonly [number, number, number])[];
}

const doorsOf = (room: RoomPlan): HouseRoomOpening[] => room.openings.filter(({ kind, height }) => kind !== 'window' && height > 1.2);

/** Whether one walks straight in from level ground, which is quickly found out and true of most houses. */
function straightIn(room: RoomPlan, walk: HouseWalkMap, bounds: HouseBounds): boolean {
  return doorsOf(room).some((door) => {
    if (!room.has(...insideOf(door, 0.6))) return false;
    let foot = 0;
    const free = (x: number, z: number): boolean => {
      foot = Math.max(0, walk.floorUnder(x, z, foot + HOUSE_STEP) ?? 0);
      const [kx, kz] = walk.keepOut(x, z, foot, ROOMY);
      return Math.hypot(kx - x, kz - z) < 0.02;
    };
    const outside = (out: number): boolean => {
      const [x, z] = [door.centre[0] + door.normal[0] * out, door.centre[2] + door.normal[1] * out];
      return x < bounds.min[0] - 0.5 || z < bounds.min[2] - 0.5 || x > bounds.max[0] + 0.5 || z > bounds.max[2] + 0.5;
    };
    // From the street, not from a yard that may be closed.
    let start = 0;
    while (!outside(start)) start += 0.5;
    for (let out = start; out >= -0.7; out -= 0.12) {
      const x = door.centre[0] + door.normal[0] * out;
      const z = door.centre[2] + door.normal[1] * out;
      if (!free(x, z)) return false;
    }
    // A room may have a yard or a porch to it, so go on to its middle.
    const [x0, z0] = insideOf(door, 0.6);
    for (let t = 0; t < 1; t += 0.05) if (!free(x0 + (room.middle[0] - x0) * t, z0 + (room.middle[1] - z0) * t)) return false;
    return Math.abs(foot - room.floor) < 0.35;
  });
}

function stands(walk: HouseWalkMap, x: number, z: number, foot: number): boolean {
  const [kx, kz] = walk.keepOut(x, z, foot, BODY);
  return Math.hypot(kx - x, kz - z) < 0.02;
}

/** How far a landing before a door goes on at the height of the floor, in metres from the door; 0 without one. */
function landingBefore({ centre, normal, depth }: HouseRoomOpening, floor: number, walk: HouseWalkMap): number {
  let end = 0;
  for (let out = 0; out < FARTHEST; out += 0.12) {
    const level = walk.floorUnder(centre[0] + normal[0] * out, centre[2] + normal[1] * out, floor + 0.3) ?? 0;
    if (Math.abs(level - floor) > 0.12) break;
    end = out;
  }
  return end > depth / 2 + 0.5 && floor > HOUSE_STEP ? end - 0.12 : 0;
}

/** A clear way through a door, down to the nearest place somebody can stand on. */
function throughDoor(room: RoomPlan, walk: HouseWalkMap, reach: Reach, most: number): HouseWay | null {
  let best: HouseWay | null = null;
  let shortest = Infinity;
  for (const door of doorsOf(room)) {
    // Past whatever stands right behind the door.
    const inside = [0.7, 0.9, 1.2, 1.6, 0.5].map((by) => insideOf(door, by)).find(([x, z]) => room.has(x, z) && stands(walk, x, z, room.floor));
    if (!inside) continue;
    const landing = landingBefore(door, room.floor, walk);
    const [x, z] = landing > 0 ? [door.centre[0] + door.normal[0] * landing, door.centre[2] + door.normal[1] * landing] : inside;
    // This one is open already, and what lies behind it is not the whole room.
    if (reach.at(x, z).some((foot) => Math.abs(foot - room.floor) < 0.35)) continue;
    for (const aside of ASIDE) {
      for (let out = Math.max(door.depth / 2, landing) + 0.35; out < FARTHEST; out += 0.12) {
        const px = door.centre[0] + door.normal[0] * out - door.normal[1] * aside;
        const pz = door.centre[2] + door.normal[1] * out + door.normal[0] * aside;
        const foot = reach.at(px, pz).filter((level) => Math.abs(room.floor - level) <= Math.min(most, Math.max(0.5, (landing > 0 ? out - landing : out + 0.6) * STEEPEST_STEPS))
          // Not from under a landing or a stair.
          && (walk.floorUnder(px, pz, room.floor + 0.3) ?? 0) < level + 0.3).sort((m, n) => n - m)[0];
        if (foot === undefined) continue;
        // Straight on is worth a detour of half a metre.
        const long = out + Math.abs(aside) * 1.5;
        if (long < shortest) {
          shortest = long;
          best = {
            kind: Math.abs(room.floor - foot) > 0.62 ? 'steps' : 'door', from: [px, foot, pz], to: [x, room.floor, z],
            width: Math.max(0.5, Math.min(1.4, door.width - 0.35))
          };
        }
        break;
      }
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

/** The house as it will be once rooms without a floor have one. */
function withBoards(walk: HouseWalkMap, rooms: readonly RoomPlan[]): HouseWalkMap {
  return {
    ...walk,
    floorUnder(x, z, top) {
      const built = walk.floorUnder(x, z, top);
      const boards = Math.max(...rooms.map((room) => (room.floor <= top && room.has(x, z) ? room.floor : -Infinity)));
      return boards > (built ?? -Infinity) ? boards : built;
    }
  };
}

/** Finds which rooms cannot be entered on foot, and makes a way into each: a freed doorway, steps before it, or a ladder. */
export function connectRooms(plans: readonly RoomPlan[], bare: HouseWalkMap, bounds: HouseBounds, random: () => number): ConnectedRooms {
  const walk = withBoards(bare, plans);
  if (plans.every((room) => straightIn(room, walk, bounds))) return { rooms: plans, ways: [], trodden: [] };
  const ways: HouseWay[] = [];
  const given = new Set<RoomPlan>();
  for (;;) {
    const reach = new Reach(withHouseWays(walk, ways), bounds, plans);
    const lost = plans.filter((room) => !reach.has(room));
    const inside = plans.filter((room) => reach.has(room));
    const trodden = inside.flatMap((room) => reach.wayInto(room));
    let found: HouseWay | null = null;
    if (lost.length === 0) {
      // What only just lets a body through may not once the floors are laid, so such a doorway is freed as well.
      const roomy = new Reach(withHouseWays(walk, ways), bounds, plans, undefined, ROOMY);
      for (const room of plans) {
        if (given.has(room) || roomy.has(room)) continue;
        given.add(room);
        const way = throughDoor(room, walk, roomy, STEPS_RISE);
        if (way?.kind === 'door') ways.push(way);
      }
      return { rooms: inside, ways, trodden };
    }
    for (const room of lost) {
      if (given.has(room)) continue;
      found = throughDoor(room, walk, reach, STEPS_RISE) ?? ladderTo(room, inside, random);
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
        found = throughDoor(room, walk, reach, FARTHEST);
        if (found) break;
      }
    }
    if (!found) return { rooms: inside, ways, trodden };
    ways.push(found);
  }
}
