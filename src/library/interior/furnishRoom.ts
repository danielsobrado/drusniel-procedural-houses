import type { HouseWalkMap } from '../walkMap';
import { FURNISHINGS, drawRug, type Furniture, type Furnishing } from './furniture';
import type { Frame, RoomBuilder, Tone } from './RoomBuilder';
import type { HouseOpening, HouseWay } from './HouseInterior';
import { ROOM_CELL, insideOf, type RoomPlan } from './RoomPlan';

const TRIES = 240;
/** Metres kept free inside a door, and between free-standing things and everything else. */
const DOOR_CLEAR = 1;
const AISLE = 0.62;
const WINDOW_SILL = 0.75;
/** A room of this many square metres has a piece of furniture for each. */
const AREA_EACH = 3.6;
const BOARD = 0.24;
const FLOOR_TONE: Tone = [0.25, 0.155, 0.085];
/** Metres above a ceiling. */
const SHADE_BOARD = 0.12;
const CEILING_TONE: Tone = [0.27, 0.215, 0.155];
const BEAM_TONE: Tone = [0.15, 0.09, 0.05];
const BEAM_EVERY = 1.05;

export interface RoomLight {
  readonly at: readonly [number, number, number];
  readonly strength: number;
}

export interface FurnishedRoom {
  readonly lights: readonly RoomLight[];
  readonly middle: readonly [number, number];
}

/** Grid square of taken floor, kept beside the plan so that the plan stays what was built. */
class Taken {
  private readonly cells: Uint8Array;

  public constructor(private readonly room: RoomPlan) {
    this.cells = new Uint8Array(room.cells.length);
  }

  public free(x: number, z: number): boolean {
    return this.room.has(x, z) && this.cells[this.index(x, z)] === 0;
  }

  public takeCircle(x: number, z: number, radius: number): void {
    for (let dx = -radius; dx <= radius; dx += ROOM_CELL) for (let dz = -radius; dz <= radius; dz += ROOM_CELL) if (Math.hypot(dx, dz) <= radius) this.take(x + dx, z + dz);
  }

  public take(x: number, z: number): void {
    if (this.room.has(x, z)) this.cells[this.index(x, z)] = 1;
  }

  private index(x: number, z: number): number {
    return Math.floor((z - this.room.z0) / ROOM_CELL) * this.room.columns + Math.floor((x - this.room.x0) / ROOM_CELL);
  }
}

/** Every point of a rectangle in a frame, a little closer together than the cells. */
function covers(frame: Frame, x0: number, x1: number, z0: number, z1: number, test: (x: number, z: number) => boolean): boolean {
  const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
  const [nx, nz] = [Math.max(1, Math.ceil((x1 - x0) / 0.09)), Math.max(1, Math.ceil((z1 - z0) / 0.09))];
  for (let i = 0; i <= nx; i += 1) {
    for (let k = 0; k <= nz; k += 1) {
      const [px, pz] = [x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * k) / nz];
      if (!test(frame.x + px * cos + pz * sin, frame.z - px * sin + pz * cos)) return false;
    }
  }
  return true;
}

/** Lays the floor if there is none, hangs beams under the ceiling and puts in what somebody living there would have. */
export function furnishRoom(b: RoomBuilder, room: RoomPlan, walk: HouseWalkMap, use: Furnishing, random: () => number, ways: readonly HouseWay[] = [], doors: readonly HouseOpening[] = [], trodden: readonly (readonly [number, number, number])[] = []): FurnishedRoom {
  const door = room.openings.find(({ kind }) => kind !== 'window');
  const yaw = door ? Math.atan2(door.normal[0], door.normal[1]) : 0;
  const middle = room.middle;
  // What the house has for a floor and a ceiling reaches into its walls, and would be lit as they are outside.
  layBoards(b, room, yaw, room.floor, 1, FLOOR_TONE, random);
  if (hasLevelCeiling(room, walk)) layBoards(b, room, yaw + Math.PI / 2, room.ceiling, -1, CEILING_TONE, random);
  if (room.ceiling - room.floor < 4.5) hangBeams(b, room, yaw);

  const taken = new Taken(room);
  for (const opening of room.openings) {
    const doorway = opening.kind !== 'window';
    for (let by = 0; by <= (doorway ? 0.7 : 0); by += 0.35) taken.takeCircle(...insideOf(opening, by), doorway ? Math.max(DOOR_CLEAR, opening.width / 2 + 0.35) * (by > 0.5 ? 0.6 : 1) : 0);
  }
  // A way from every door to the middle stays free, so that nothing walls the room off.
  for (const opening of room.openings) {
    if (opening.kind === 'window') continue;
    const [x, z] = insideOf(opening);
    for (let t = 0; t <= 1; t += 0.05) taken.takeCircle(x + (middle[0] - x) * t, z + (middle[1] - z) * t, 0.42);
  }
  // Where that is not straight, the way that was found.
  for (const [x, foot, z] of trodden) if (Math.abs(foot - room.floor) < 0.4) taken.takeCircle(x, z, 0.42);
  // A door of the next room opens into this one.
  for (const door of doors) {
    if (door.kind === 'window' || Math.abs(door.centre[1] - room.floor) > 1) continue;
    const before = [0.35, 0.7, 1.05, 1.4].map((by) => insideOf(door, -door.depth - by)).find((spot) => room.has(...spot));
    if (!before) continue;
    const [x, z] = before;
    taken.takeCircle(x, z, DOOR_CLEAR);
    for (let t = 0; t <= 1; t += 0.05) taken.takeCircle(x + (middle[0] - x) * t, z + (middle[1] - z) * t, 0.42);
  }
  for (const { kind, from, to } of ways) {
    for (const [x, y, z] of [from, to]) {
      if (Math.abs(y - room.floor) > 0.4 || !room.has(x, z)) continue;
      taken.takeCircle(x, z, 0.65);
      // From the foot of a ladder, too, one gets to the middle.
      for (let t = 0; t <= 1; t += 0.05) taken.takeCircle(x + (middle[0] - x) * t, z + (middle[1] - z) * t, 0.42);
    }
    if (kind === 'ladder') for (let t = 0; t <= 1; t += 0.1) taken.takeCircle(from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t, 0.5);
  }
  const lights: RoomLight[] = [];
  const wanted = Math.min(FURNISHINGS[use].length, Math.max(1, Math.round(room.area / AREA_EACH)));
  let placed = 0;
  for (const piece of FURNISHINGS[use] as readonly Furniture[]) {
    if (placed >= wanted) break;
    const frame = findSpot(room, taken, piece, yaw, random);
    if (!frame) continue;
    placed += 1;
    piece.draw(b, frame, random, room.ceiling - room.floor);
    if (piece.stands === 'free' && piece.size[0] > 1) drawRug(b, { ...frame, yaw: frame.yaw + (random() - 0.5) * 0.08 }, piece.size[0] + 0.5, piece.size[1] + 0.2, random);
    const [width, depth] = piece.size;
    covers(frame, -width / 2 - 0.05, width / 2 + 0.05, -depth / 2, depth / 2 + (piece.stands === 'wall' ? piece.front : AISLE * 0.6), (x, z) => {
      taken.take(x, z);
      return true;
    });
    if (piece.fire) {
      const [x, y, z, strength] = piece.fire;
      const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
      lights.push({ at: [frame.x + x * cos + z * sin, frame.y + y, frame.z - x * sin + z * cos], strength });
    }
  }
  return { lights, middle };
}

/** Whether the ceiling is level, not the underside of a roof. */
function hasLevelCeiling(room: RoomPlan, walk: HouseWalkMap): boolean {
  const [x0, z0, x1, z1] = room.bounds;
  let [level, all] = [0, 0];
  for (let x = x0 + 0.2; x < x1; x += 0.45) {
    for (let z = z0 + 0.2; z < z1; z += 0.45) {
      if (!room.has(x, z)) continue;
      all += 1;
      if (Math.abs((walk.ceilingOver(x, z, room.floor + 1.7) ?? Infinity) - room.ceiling) < 0.08) level += 1;
    }
  }
  return level > all * 0.85;
}

function findSpot(room: RoomPlan, taken: Taken, piece: Furniture, yaw: number, random: () => number): Frame | null {
  const [x0, z0, x1, z1] = room.bounds;
  const [width, depth] = piece.size;
  const free = (x: number, z: number): boolean => taken.free(x, z);
  const highBack = piece.fire && piece.stands === 'wall' || width > 1.2;
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const frame = { x: x0 + random() * (x1 - x0), y: room.floor + 0.012, z: z0 + random() * (z1 - z0), yaw: yaw + Math.floor(random() * 4) * (Math.PI / 2) };
    if (!room.has(frame.x, frame.z)) continue;
    if (piece.stands === 'free') {
      frame.yaw = yaw + Math.floor(random() * 2) * (Math.PI / 2);
      if (covers(frame, -width / 2 - AISLE, width / 2 + AISLE, -depth / 2 - AISLE * 0.8, depth / 2 + AISLE * 0.8, (x, z) => room.has(x, z))
        && covers(frame, -width / 2, width / 2, -depth / 2, depth / 2, free)) return frame;
      continue;
    }
    const [sin, cos] = [Math.sin(frame.yaw), Math.cos(frame.yaw)];
    // Slide it back until it meets the wall.
    let back = 0;
    while (back < 9 && room.has(frame.x - sin * back, frame.z - cos * back)) back += 0.05;
    frame.x -= sin * (back - depth / 2 - 0.06);
    frame.z -= cos * (back - depth / 2 - 0.06);
    if (!covers(frame, -width / 2, width / 2, -depth / 2 + 0.06, depth / 2 + piece.front, free)) continue;
    const walled = [-0.4, 0, 0.4].filter((share) => !room.has(frame.x + cos * width * share - sin * (depth / 2 + 0.2), frame.z - sin * width * share - cos * (depth / 2 + 0.2))).length;
    if (walled < 3) continue;
    const beforeWindow = room.openings.some((opening) => opening.kind === 'window' && opening.centre[1] - room.floor > WINDOW_SILL - 0.4
      && Math.hypot(opening.centre[0] - frame.x, opening.centre[2] - frame.z) < width / 2 + opening.width / 2 + depth / 2);
    if (highBack && beforeWindow && attempt < TRIES * 0.7) continue;
    return frame;
  }
  return null;
}

/** Boards from wall to wall, and a hand's breadth under it, so that no gap shows. `side` is 1 on a floor and -1 under a ceiling. */
function layBoards(b: RoomBuilder, room: RoomPlan, yaw: number, height: number, side: 1 | -1, tone: Tone, random: () => number): void {
  const [low, high] = side === 1 ? [-0.05, 0.012] : [-0.016, 0.03];
  acrossRoom(room, yaw, BOARD, 0.2, (frame, from, to) => {
    // Above a ceiling, where nobody sees it, one more board keeps out the sun that a shadow map lets by.
    if (side === -1) b.box(frame, [from, SHADE_BOARD, -BOARD / 2 - 0.01], [to, SHADE_BOARD + 0.02, BOARD / 2 + 0.01], tone, { only: 'bottom' });
    for (let start = from; start < to - 0.01;) {
      const end = to - start < 2.6 ? to : start + 1.3 + random() * 1.4;
      // They overlap by a hair and lie unevenly, so that nothing shows between them.
      const lie = (random() - 0.5) * 0.003;
      b.box(frame, [start - 0.003, low + lie, -BOARD / 2 - 0.004], [end + 0.003, high + lie, BOARD / 2 + 0.004], tone, { skew: 0.001, tint: 0.4, only: side === 1 ? 'top' : 'bottom' });
      start = end;
    }
  }, height);
}

function hangBeams(b: RoomBuilder, room: RoomPlan, yaw: number): void {
  acrossRoom(room, yaw, BEAM_EVERY, 0.16, (frame, from, to) => {
    if (to - from > 1) b.box(frame, [from, -0.17, -0.075], [to, 0.01, 0.075], BEAM_TONE, { skew: 0.012, tint: 0.25 });
  }, room.ceiling);
}

/** Visits strips laid across a room, each with the stretch that lies inside it. */
function acrossRoom(room: RoomPlan, yaw: number, step: number, over: number, visit: (frame: Frame, from: number, to: number) => void, y: number): void {
  const [x0, z0, x1, z1] = room.bounds;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const reach = Math.hypot(x1 - x0, z1 - z0) / 2 + 0.3;
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  for (let off = -Math.ceil(reach / step) * step; off <= reach; off += step) {
    const frame = { x: cx + sin * off, y, z: cz + cos * off, yaw };
    let start: number | null = null;
    for (let u = -reach; u <= reach + 0.05; u += 0.05) {
      const inside = [-0.3, 0, 0.3].some((share) => room.has(frame.x + u * cos + sin * step * share, frame.z - u * sin + cos * step * share));
      if (inside && start === null) start = u;
      if (!inside && start !== null) {
        visit(frame, start - over, u + over);
        start = null;
      }
    }
  }
}
