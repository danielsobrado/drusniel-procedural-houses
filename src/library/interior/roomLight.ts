import type { OpenPart } from '../meshPieces';
import type { RoomLight } from './furnishRoom';
import type { RoomPlan } from './RoomPlan';

export interface LitRoom {
  readonly plan: RoomPlan;
  readonly lights: readonly RoomLight[];
}

/** Vertices this close, in metres, that face the same way share their light. */
const PLACE = 0.22;
/** What floor and walls throw back into every corner, as a share of what comes in. */
const BOUNCE = 0.42;
const DARKEST = 0.035;
const FIRE = 0.9;
/** How far off a face the light is looked up, to tell the room's side of a wall from the street's. */
const OFF = 0.13;

/**
 * Bakes what a room's own light does to every vertex, two bytes each: the share of the sky it sees through the doors
 * and windows (255 outdoors), and what it gets from the fire and candles. No light source is needed when it is drawn.
 */
export function bakeRoomLight(parts: readonly OpenPart[], rooms: readonly LitRoom[]): Uint8Array[] {
  const known = new Map<string, number>();
  const spread = rooms.map(({ plan }) => {
    const open = plan.openings.reduce((sum, { width, height }) => sum + width * height, 0);
    return DARKEST + (BOUNCE * open) / (open + plan.area * 0.35 + 1e-3);
  });
  const boxes = rooms.map(({ plan }) => plan.bounds);
  return parts.map(({ positions, normals }) => {
    const light = new Uint8Array((positions.length / 3) * 2);
    for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
      const i = vertex * 3;
      const [x, y, z] = [positions[i] as number, positions[i + 1] as number, positions[i + 2] as number];
      const [nx, ny, nz] = [normals[i] as number, normals[i + 1] as number, normals[i + 2] as number];
      const [px, pz] = [x + nx * OFF, z + nz * OFF];
      const index = rooms.findIndex(({ plan }, at) => {
        const [x0, z0, x1, z1] = boxes[at] as [number, number, number, number];
        if (px < x0 - 0.15 || px > x1 + 0.15 || pz < z0 - 0.15 || pz > z1 + 0.15 || y < plan.floor - 0.08 || y > plan.ceiling + 0.06) return false;
        return plan.has(px, pz) || plan.has(x + nx * 0.28, z + nz * 0.28)
          // Floors, ceilings and what stands on them: anything beside free floor.
          || Math.abs(ny) > 0.6 && [-0.15, 0.15].some((d) => plan.has(px + d, pz) || plan.has(px, pz + d))
          || Math.min(px - x0, x1 - px, pz - z0, z1 - pz) > 0.25 && nearFloor(plan, px, pz);
      });
      if (index < 0) {
        light[vertex * 2] = 255;
        continue;
      }
      const axis = Math.abs(nx) > Math.abs(ny) && Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 0 : 1) : Math.abs(ny) > Math.abs(nz) ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
      const key = `${index}|${Math.round(x / PLACE)}|${Math.round(y / PLACE)}|${Math.round(z / PLACE)}|${axis}`;
      let packed = known.get(key);
      if (packed === undefined) {
        packed = lightAt(rooms[index] as LitRoom, spread[index] as number, x, y, z, nx, ny, nz);
        known.set(key, packed);
      }
      light[vertex * 2] = packed >> 8;
      light[vertex * 2 + 1] = packed & 255;
    }
    return light;
  });
}

/** Furniture covers the floor it stands on, which is no longer free, but it stands in the room all the same. */
function nearFloor(plan: RoomPlan, x: number, z: number): boolean {
  return [0.35, 0.7].some((d) => plan.has(x + d, z) || plan.has(x - d, z) || plan.has(x, z + d) || plan.has(x, z - d));
}

function lightAt({ plan, lights }: LitRoom, spread: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
  let sky = spread;
  for (const { centre, normal, width, height } of plan.openings) {
    const [dx, dy, dz] = [centre[0] - x, centre[1] + height / 2 - y, centre[2] - z];
    const square = dx * dx + dy * dy + dz * dz + 0.02;
    const distance = Math.sqrt(square);
    const leaving = Math.max(0, (dx * normal[0] + dz * normal[1]) / distance);
    const facing = Math.max(0, (dx * nx + dy * ny + dz * nz) / distance * 0.8 + 0.2);
    const area = width * height;
    sky += (area * leaving * facing) / (Math.PI * square + area) * 1.5;
  }
  let fire = 0;
  for (const { at, strength } of lights) {
    const [dx, dy, dz] = [at[0] - x, at[1] - y, at[2] - z];
    const square = dx * dx + dy * dy + dz * dz;
    const facing = Math.max(0.12, ((dx * nx + dy * ny + dz * nz) / Math.sqrt(square + 1e-4)) * 0.75 + 0.25);
    fire += (strength * FIRE * facing) / (0.7 + square * 0.55);
  }
  return (Math.round(Math.min(1, sky) * 255) << 8) | Math.round(Math.min(1, fire) * 254);
}
