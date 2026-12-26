import { FreeFloor, covers } from './FreeFloor';
import type { Furniture } from './furniture/Furniture';
import type { Frame } from './RoomBuilder';
import type { RoomPlan } from './RoomPlan';

const TRIES = 240;
/** Good places looked at before the best is taken. */
const CHOICE = 14;
/** Metres kept between free-standing things and everything else. */
export const AISLE = 0.62;
const WINDOW_SILL = 0.75;
/** What a place is judged by. */
const WEIGHT = { beside: 0.45, access: 0.2, light: 0.15, corner: 0.1, chance: 0.1 } as const;
/** A flue is where it is: a hearth goes under it if it can. */
const FLUE = 4;
const HIDES_WINDOW = 0.7;

export interface Surroundings {
  readonly room: RoomPlan;
  readonly floor: FreeFloor;
  readonly flues: readonly (readonly [number, number])[];
  /** What stands in the room already. */
  readonly placed: readonly { readonly id: string; readonly frame: Frame }[];
  readonly yaw: number;
}

const away = (frame: Frame, x: number, z: number): number => Math.hypot(frame.x - x, frame.z - z);
/** 1 right beside, 0 at `far` metres. */
const closeness = (distance: number, far = 6): number => Math.max(0, 1 - distance / far);

/** The best of several places where a piece may stand, or null when there is none. */
export function findSpot(around: Surroundings, piece: Furniture, random: () => number): Frame | null {
  let best: Frame | null = null;
  let most = -Infinity;
  let found = 0;
  const choice = piece.near?.includes('flue') && around.flues.length > 0 ? CHOICE * 4 : CHOICE;
  for (let attempt = 0; attempt < TRIES && found < choice; attempt += 1) {
    const frame = piece.stands === 'free' ? freePlace(around, piece, random) : wallPlace(around, piece, random);
    if (!frame) continue;
    found += 1;
    const score = judge(around, piece, frame) + random() * WEIGHT.chance;
    if (score > most) [best, most] = [frame, score];
  }
  return best;
}

function somewhere({ room, yaw }: Surroundings, turns: number, random: () => number): { x: number; y: number; z: number; yaw: number } | null {
  const [x0, z0, x1, z1] = room.bounds;
  const frame = { x: x0 + random() * (x1 - x0), y: room.floor + 0.012, z: z0 + random() * (z1 - z0), yaw: yaw + Math.floor(random() * turns) * (Math.PI / 2) };
  return room.has(frame.x, frame.z) ? frame : null;
}

function freePlace(around: Surroundings, { size: [width, depth] }: Furniture, random: () => number): Frame | null {
  const { room, floor } = around;
  const frame = somewhere(around, 2, random);
  if (!frame) return null;
  const roomy = covers(frame, -width / 2 - AISLE, width / 2 + AISLE, -depth / 2 - AISLE * 0.8, depth / 2 + AISLE * 0.8, (x, z) => room.has(x, z));
  return roomy && covers(frame, -width / 2, width / 2, -depth / 2, depth / 2, (x, z) => floor.has(x, z)) ? frame : null;
}

function wallPlace(around: Surroundings, { size: [width, depth], front }: Furniture, random: () => number): Frame | null {
  const { room, floor } = around;
  const frame = somewhere(around, 4, random);
  if (!frame) return null;
  const [sin, cos] = [Math.sin(frame.yaw), Math.cos(frame.yaw)];
  // Slide it back until it meets the wall.
  let back = 0;
  while (back < 9 && room.has(frame.x - sin * back, frame.z - cos * back)) back += 0.05;
  frame.x -= sin * (back - depth / 2 - 0.06);
  frame.z -= cos * (back - depth / 2 - 0.06);
  if (!covers(frame, -width / 2, width / 2, -depth / 2 + 0.06, depth / 2 + front, (x, z) => floor.has(x, z))) return null;
  const walled = [-0.4, 0, 0.4].every((share) => !room.has(frame.x + cos * width * share - sin * (depth / 2 + 0.2), frame.z - sin * width * share - cos * (depth / 2 + 0.2)));
  return walled ? frame : null;
}

function judge({ room, flues, placed }: Surroundings, piece: Furniture, frame: Frame): number {
  const windows = room.openings.filter(({ kind }) => kind === 'window');
  const doors = room.openings.filter(({ kind }) => kind !== 'window');
  const nearest = (places: readonly (readonly [number, number])[]): number => Math.min(Infinity, ...places.map(([x, z]) => away(frame, x, z)));
  const toDoor = nearest(doors.map(({ centre }) => [centre[0], centre[2]] as const));
  const toWindow = nearest(windows.map(({ centre }) => [centre[0], centre[2]] as const));
  let score = 0;
  for (const wish of piece.near ?? []) {
    if (wish === 'flue') score += flues.length > 0 ? FLUE * closeness(nearest(flues), 12) : 0;
    else if (wish === 'door') score += WEIGHT.beside * closeness(toDoor);
    else if (wish === 'away') score += WEIGHT.beside * (1 - closeness(toDoor, 8));
    else if (wish === 'window') score += WEIGHT.light * closeness(toWindow, 4);
    else score += WEIGHT.beside * closeness(nearest(placed.filter(({ id }) => id === wish).map(({ frame: at }) => [at.x, at.z] as const)));
  }
  // The same thing twice stands apart, or right beside its like.
  const twin = nearest(placed.filter(({ id }) => id === piece.id).map(({ frame: at }) => [at.x, at.z] as const));
  if (piece.stands === 'free' && Number.isFinite(twin)) {
    const like = placed.find(({ id }) => id === piece.id) as { readonly frame: Frame };
    // Long tables stand in line with one another.
    score += Math.abs(Math.sin(frame.yaw - like.frame.yaw)) < 0.1 ? 0.35 : 0;
    const [dx, dz] = [frame.x - like.frame.x, frame.z - like.frame.z];
    const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
    score += 0.3 * closeness(Math.min(Math.abs(dx * cos - dz * sin), Math.abs(dx * sin + dz * cos)), 1);
  }
  score += WEIGHT.access * Math.min(1, toDoor / 2.5);
  if (piece.stands === 'wall') {
    const [width, depth] = piece.size;
    const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
    const cornered = [-1, 1].some((side) => !room.has(frame.x + cos * side * (width / 2 + 0.25) + sin * depth * 0.2, frame.z - sin * side * (width / 2 + 0.25) + cos * depth * 0.2));
    score += WEIGHT.corner * (cornered ? 1 : 0);
    const hides = windows.some(({ centre, width: wide }) => centre[1] - room.floor > WINDOW_SILL - 0.4 && away(frame, centre[0], centre[2]) < width / 2 + wide / 2 + depth / 2
      // Only the wall behind it counts.
      && Math.abs((centre[0] - frame.x) * sin + (centre[2] - frame.z) * cos + depth / 2) < 0.7);
    if (hides && piece.tall) score -= HIDES_WINDOW;
  }
  return score;
}
