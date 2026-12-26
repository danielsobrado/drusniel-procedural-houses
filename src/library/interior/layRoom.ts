import type { HouseWalkMap } from '../walkMap';
import type { RoomStyle } from './interiorConfig';
import type { Frame, RoomBuilder } from './RoomBuilder';
import { insideOf, type RoomPlan } from './RoomPlan';
import { shaded, type Stuff } from './stuff';

const BOARD = 0.24;
const FLAG = 0.58;
/** Metres above a ceiling. */
const SHADE_BOARD = 0.12;
const BEAM_EVERY = 1.05;
/** Metres from a door that rain is carried in. */
const DAMP = 1.5;
/** A higher room shows its roof. */
const LOW_CEILING = 4.5;

/** Lays the floor, boards the ceiling and hangs beams under it. What the house has for them reaches into its walls, and would be lit as they are outside. */
export function layRoom(b: RoomBuilder, room: RoomPlan, walk: HouseWalkMap, style: RoomStyle, yaw: number, flagged: boolean, random: () => number): void {
  if (flagged) layFlags(b, room, yaw, style, random);
  else layBoards(b, room, yaw, room.floor, 1, style.boards, random);
  if (hasLevelCeiling(room, walk)) layBoards(b, room, yaw + Math.PI / 2, room.ceiling, -1, style.ceiling, random);
  if (room.ceiling - room.floor < LOW_CEILING) hangBeams(b, room, yaw, style.beam);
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

/** Slabs in rows on a bed of earth, dark and smooth where wet boots come in. */
function layFlags(b: RoomBuilder, room: RoomPlan, yaw: number, { flags, boards }: RoomStyle, random: () => number): void {
  const doors = room.openings.filter(({ kind }) => kind !== 'window').map((door) => insideOf(door, 0));
  const joint = shaded({ tone: boards.tone, surface: flags.surface }, 0.45);
  acrossRoom(room, yaw, FLAG, 0.2, (frame, from, to) => {
    b.box(frame, [from, -0.05, -FLAG / 2 - 0.004], [to, 0.004, FLAG / 2 + 0.004], joint, { skew: 0, only: 'top' });
    for (let start = from; start < to - 0.01;) {
      const end = to - start < 1.1 ? to : start + 0.42 + random() * 0.5;
      const middle = (start + end) / 2;
      const [x, z] = [frame.x + middle * Math.cos(frame.yaw), frame.z - middle * Math.sin(frame.yaw)];
      const near = Math.min(Infinity, ...doors.map(([dx, dz]) => Math.hypot(dx - x, dz - z)));
      const damp = Math.max(0, 1 - near / DAMP) * (0.6 + random() * 0.4);
      const { tone, surface: [rough, ...rest] } = shaded(flags, 1 - damp * 0.42);
      const lie = (random() - 0.5) * 0.003;
      b.box(frame, [start + 0.005, -0.05, -FLAG / 2 + 0.005], [end - 0.005, 0.011 + lie, FLAG / 2 - 0.005], { tone, surface: [Math.round(rough * (1 - damp * 0.55)), ...rest] }, { skew: 0.004, tint: 0.22, only: 'top' });
      start = end;
    }
  }, room.floor);
}

/** Boards from wall to wall, and a hand's breadth under it, so that no gap shows. `side` is 1 on a floor and -1 under a ceiling. */
function layBoards(b: RoomBuilder, room: RoomPlan, yaw: number, height: number, side: 1 | -1, of: Stuff, random: () => number): void {
  const [low, high] = side === 1 ? [-0.05, 0.012] : [-0.016, 0.03];
  acrossRoom(room, yaw, BOARD, 0.2, (frame, from, to) => {
    // Above a ceiling, where nobody sees it, one more board keeps out the sun that a shadow map lets by.
    if (side === -1) b.box(frame, [from, SHADE_BOARD, -BOARD / 2 - 0.01], [to, SHADE_BOARD + 0.02, BOARD / 2 + 0.01], of, { only: 'bottom' });
    for (let start = from; start < to - 0.01;) {
      const end = to - start < 2.6 ? to : start + 1.3 + random() * 1.4;
      // They overlap by a hair and lie unevenly, so that nothing shows between them.
      const lie = (random() - 0.5) * 0.003;
      b.box(frame, [start - 0.003, low + lie, -BOARD / 2 - 0.004], [end + 0.003, high + lie, BOARD / 2 + 0.004], of, { skew: 0.001, tint: 0.34, only: side === 1 ? 'top' : 'bottom' });
      start = end;
    }
  }, height);
}

function hangBeams(b: RoomBuilder, room: RoomPlan, yaw: number, of: Stuff): void {
  acrossRoom(room, yaw, BEAM_EVERY, 0.16, (frame, from, to) => {
    if (to - from > 1) b.box(frame, [from, -0.17, -0.075], [to, 0.01, 0.075], of, { skew: 0.012, tint: 0.25 });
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
