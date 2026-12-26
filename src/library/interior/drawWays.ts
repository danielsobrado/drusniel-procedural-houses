import type { HouseWalkMap } from '../walkMap';
import type { HouseWay } from './HouseInterior';
import type { RoomStyle } from './interiorConfig';
import type { Frame, RoomBuilder } from './RoomBuilder';
import type { RoomPlan } from './RoomPlan';
import { SOOT } from './stuff';

const TREAD = 0.23;

/** Looks from a way's foot to its head: z runs along it. */
function frameOf({ from, to }: HouseWay): { frame: Frame; run: number; rise: number } {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  return { frame: { x: from[0], y: from[1], z: from[2], yaw: Math.atan2(dx, dz) }, run: Math.hypot(dx, dz), rise: to[1] - from[1] };
}

/** Blocks laid before a door, only where nothing carries the feet yet. */
function drawSteps(b: RoomBuilder, way: HouseWay, walk: HouseWalkMap, { stone }: RoomStyle): void {
  const { frame, run, rise } = frameOf(way);
  const count = Math.ceil(rise / TREAD);
  const half = way.width / 2 + 0.18;
  for (let i = 0; i < count; i += 1) {
    const [near, far] = [(run * i) / count, (run * (i + 1)) / count];
    const top = (rise * (i + 0.8)) / count;
    const middle = (near + far) / 2;
    const [x, z] = [frame.x + Math.sin(frame.yaw) * middle, frame.z + Math.cos(frame.yaw) * middle];
    const there = walk.floorUnder(x, z, frame.y + top + 0.25) ?? 0;
    if (there > frame.y + top - 0.12) continue;
    b.box(frame, [-half, there - frame.y - 0.04, near - 0.03], [half, top, far + 0.03], stone, { skew: 0.014, tint: 0.3 });
  }
}

/** Two rails and rungs, and the hatch above. */
function drawLadder(b: RoomBuilder, way: HouseWay, low: RoomPlan | undefined, { frame: wood }: RoomStyle): void {
  const { frame, run, rise } = frameOf(way);
  const half = way.width / 2;
  // Short enough over the floor above to step past.
  const over = 0.4 / rise;
  for (const side of [-1, 1]) b.beam(frame, [side * half, 0, 0], [side * half, rise * (1 + over), run * (1 + over)], 0.045, wood);
  const rungs = Math.round(rise / 0.27);
  for (let i = 1; i <= rungs; i += 1) b.box({ ...frame }, [-half, (rise * i) / rungs - 0.045, (run * i) / rungs - 0.05], [half, (rise * i) / rungs - 0.01, (run * i) / rungs + 0.05], wood, { skew: 0.006, tint: 0.3 });
  const hatch = (y: number, z0: number, z1: number, up: number): void => {
    const wide = half + 0.1;
    b.box(frame, [-wide, y, z0], [wide, y + 0.006 * up, z1], SOOT, { skew: 0, tint: 0 });
    for (const [x0, x1, a, c] of [[-wide - 0.07, -wide, z0 - 0.07, z1 + 0.07], [wide, wide + 0.07, z0 - 0.07, z1 + 0.07], [-wide, wide, z0 - 0.07, z0], [-wide, wide, z1, z1 + 0.07]] as const) {
      b.box(frame, [x0, Math.min(y, y + 0.035 * up), a], [x1, Math.max(y, y + 0.035 * up), c], wood, { skew: 0.004 });
    }
  };
  const ceiling = low ? low.ceiling - frame.y : rise - 0.1;
  hatch(rise + 0.018, run - 0.62, run + 0.12, 1);
  if (ceiling < rise) hatch(ceiling - 0.018, Math.max(0, (run * ceiling) / rise - 0.62), (run * ceiling) / rise + 0.12, -1);
}

/** Builds what the ways of a house need to be seen: a freed doorway needs nothing. */
export function drawWays(b: RoomBuilder, ways: readonly HouseWay[], rooms: readonly RoomPlan[], walk: HouseWalkMap, style: RoomStyle): void {
  for (const way of ways) {
    if (way.kind === 'steps') drawSteps(b, way, walk, style);
    if (way.kind === 'ladder') drawLadder(b, way, rooms.find((room) => Math.abs(room.floor - way.from[1]) < 0.1 && room.has(way.from[0], way.from[2])), style);
  }
}
