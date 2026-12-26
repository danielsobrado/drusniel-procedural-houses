import type { HouseWalkMap } from '../walkMap';
import { arrangeNave } from './arrangeNave';
import { AISLE, findSpot } from './findSpot';
import { FreeFloor } from './FreeFloor';
import { pick, type Kit } from './furniture/Furniture';
import type { HouseOpening, HousePiece, HouseWay } from './HouseInterior';
import type { RoomStyle } from './interiorConfig';
import { layRoom } from './layRoom';
import type { Frame, RoomBuilder } from './RoomBuilder';
import { insideOf, type RoomPlan } from './RoomPlan';
import { FLAGGED, wishesOf, type RoomUse } from './rooms';
import type { Stuff } from './stuff';

/** Metres kept free inside a door, and on each side of a way through the room. */
const DOOR_CLEAR = 1;
const WAY = 0.42;
const LADDER_CLEAR = 1.05;
/** A room of this many square metres has a piece of furniture for each. */
const AREA_EACH = 3.6;

export interface RoomLight {
  readonly at: readonly [number, number, number];
  readonly strength: number;
}

export interface FurnishedRoom {
  readonly lights: readonly RoomLight[];
  readonly middle: readonly [number, number];
  readonly pieces: readonly HousePiece[];
}

/** What stands round a room, and how one gets through it. */
export interface RoomSetting {
  readonly walk: HouseWalkMap;
  readonly use: RoomUse;
  readonly style: RoomStyle;
  /** Whether it stands on the ground. */
  readonly ground: boolean;
  readonly ways: readonly HouseWay[];
  /** Every door of the house: one of the next room may open into this one. */
  readonly doors: readonly HouseOpening[];
  readonly flues: readonly (readonly [number, number])[];
  /** Where a body walked to get in. */
  readonly trodden: readonly (readonly [number, number, number])[];
  /** A stream of chance for a name, so that one thing more changes no other. */
  chance(name: string): () => number;
}

/** Lays the floor if there is none, hangs beams under the ceiling and puts in what somebody living there would have. */
export function furnishRoom(b: RoomBuilder, room: RoomPlan, setting: RoomSetting): FurnishedRoom {
  const { walk, use, style, flues, chance } = setting;
  const door = room.openings.find(({ kind }) => kind !== 'window');
  const yaw = door ? Math.atan2(door.normal[0], door.normal[1]) : 0;
  const height = room.ceiling - room.floor;
  const kitOf = (name: string): Kit => {
    const random = chance(name);
    b.random = random;
    return { b, style, random, height };
  };
  layRoom(b, room, walk, style, yaw, setting.ground && style.flagged && FLAGGED.has(use), kitOf('floor').random);

  const floor = new FreeFloor(room);
  keepWaysFree(floor, room, setting);
  const lights: RoomLight[] = use === 'nave' ? arrangeNave(kitOf('nave'), room, floor) : [];
  const placed: { id: string; frame: Frame }[] = [];
  const wishes = wishesOf(use, style.extras[use]);
  const wanted = Math.max(1, Math.round(room.area / AREA_EACH));
  const counts = new Map<string, number>();
  for (const wish of wishes) {
    if (placed.length >= wanted) break;
    const count = (counts.get(wish.id) ?? 0) + 1;
    counts.set(wish.id, count);
    const kit = kitOf(`${wish.id}-${count}`);
    let piece = wish;
    let frame = findSpot({ room, floor, flues, placed, yaw }, piece, kit.random);
    if (!frame && wish.instead) {
      piece = wish.instead;
      frame = findSpot({ room, floor, flues, placed, yaw }, piece, kit.random);
    }
    if (!frame) continue;
    placed.push({ id: piece.id, frame });
    piece.draw(kit, frame);
    const [width, depth] = piece.size;
    if (piece.rug) drawRug(kit, { ...frame, yaw: frame.yaw + (kit.random() - 0.5) * 0.08 }, width + 0.5, depth + 0.2);
    floor.takeBox(frame, -width / 2 - 0.05, width / 2 + 0.05, -depth / 2, depth / 2 + (piece.stands === 'wall' ? piece.front : AISLE * 0.6));
    if (piece.fire) {
      const [x, y, z, strength] = piece.fire;
      const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
      lights.push({ at: [frame.x + x * cos + z * sin, frame.y + y, frame.z - x * sin + z * cos], strength });
    }
  }
  return { lights, middle: room.middle, pieces: placed.map(({ id, frame: { x, z, yaw: turn } }) => ({ id, x, z, yaw: turn })) };
}

function keepWaysFree(floor: FreeFloor, room: RoomPlan, { doors, ways, trodden }: RoomSetting): void {
  const { middle } = room;
  for (const opening of room.openings) {
    if (opening.kind === 'window') {
      floor.takeCircle(...insideOf(opening, 0), 0);
      continue;
    }
    for (let by = 0; by <= 0.7; by += 0.35) floor.takeCircle(...insideOf(opening, by), Math.max(DOOR_CLEAR, opening.width / 2 + 0.35) * (by > 0.5 ? 0.6 : 1));
    // A way from every door to the middle stays free, so that nothing walls the room off.
    floor.takeWay(insideOf(opening), middle, WAY);
  }
  // Where that is not straight, the way that was found.
  for (const [x, foot, z] of trodden) if (Math.abs(foot - room.floor) < 0.4) floor.takeCircle(x, z, WAY);
  // A door of the next room opens into this one.
  for (const door of doors) {
    if (door.kind === 'window' || Math.abs(door.centre[1] - room.floor) > 1) continue;
    const before = [0.35, 0.7, 1.05, 1.4].map((by) => insideOf(door, -door.depth - by)).find((spot) => room.has(...spot));
    if (!before) continue;
    floor.takeCircle(...before, DOOR_CLEAR);
    floor.takeWay(before, middle, WAY);
  }
  for (const { kind, from, to } of ways) {
    for (const [x, y, z] of [from, to]) {
      if (Math.abs(y - room.floor) > 0.4 || !room.has(x, z)) continue;
      // One gets to the foot of a ladder round its side.
      floor.takeCircle(x, z, kind === 'ladder' && y === from[1] ? LADDER_CLEAR : 0.65);
      // From the foot of a ladder, too, one gets to the middle.
      floor.takeWay([x, z], middle, WAY);
    }
    if (kind === 'ladder') floor.takeWay([from[0], from[2]], [to[0], to[2]], 0.5);
  }
}

/** A woven rug, lying a little crooked. */
function drawRug({ b, style, random }: Kit, frame: Frame, width: number, depth: number): void {
  const [ground, trim] = [pick(style.cloths, random), pick([...style.cloths, style.linen] as readonly Stuff[], random)];
  b.box(frame, [-width / 2, 0.002, -depth / 2], [width / 2, 0.014, depth / 2], ground, { skew: 0.004 });
  for (const side of [-1, 1]) {
    for (const [off, half] of [[0.16, 0.05], [0.3, 0.018]] as const) {
      b.box(frame, [side * (width / 2 - off) - half, 0.004, -depth / 2 + 0.04], [side * (width / 2 - off) + half, 0.0185, depth / 2 - 0.04], trim, { skew: 0.002 });
    }
  }
}
