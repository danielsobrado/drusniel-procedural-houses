import { covers, type FreeFloor } from './FreeFloor';
import { floorLight, lectern, sanctuary } from './furniture/callings';
import { moved, type Kit } from './furniture/Furniture';
import { pew } from './furniture/seating';
import type { RoomLight } from './furnishRoom';
import type { RoomPlan } from './RoomPlan';

const ROW = 1.05;
/** Half the way up the middle, in metres. */
const HALF_AISLE = 0.62;
const SIDE = 0.5;
/** A bench for fewer than two people is none. */
const SHORTEST = 1.1;
const LONGEST = 3.4;
/** Metres of clear floor before the sanctuary, and inside the door. */
const BEFORE = 1.6;
const ENTRY = 1.5;

/** Rows of pews on both sides of a way that leads from the door to the sanctuary at the far end. */
export function arrangeNave(kit: Kit, room: RoomPlan, floor: FreeFloor): RoomLight[] {
  const [x0, z0, x1, z1] = room.bounds;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const door = [...room.openings].filter(({ kind }) => kind !== 'window').sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const alongZ = z1 - z0 >= x1 - x0;
  // From the sanctuary one looks at the door.
  const toDoor = door ? (alongZ ? door.centre[2] - cz : door.centre[0] - cx) : 1;
  const yaw = alongZ ? (toDoor >= 0 ? 0 : Math.PI) : (toDoor >= 0 ? Math.PI / 2 : -Math.PI / 2);
  const [length, width] = alongZ ? [z1 - z0, x1 - x0] : [x1 - x0, z1 - z0];
  const origin = { x: cx, y: room.floor + 0.012, z: cz, yaw };
  const lights: RoomLight[] = [];
  const light = (x: number, y: number, z: number, strength: number): void => {
    const at = moved(origin, x, y, z);
    lights.push({ at: [at.x, at.y, at.z], strength });
  };
  const end = -length / 2;
  const altar = moved(origin, 0, 0, end + 1.5);
  if (covers(altar, -1.1, 1.1, -0.7, 0.6, (x, z) => room.has(x, z))) {
    sanctuary(kit, altar, width);
    floor.takeBox(altar, -1.2, 1.2, -1, 0.8);
    light(0, 1.5, end + 1.3, 0.5);
    const reader = moved(origin, 1.55, 0, end + 2.75, 0.35);
    if (covers(reader, -0.3, 0.3, -0.3, 0.3, (x, z) => floor.has(x, z))) lectern(kit, reader);
  }
  for (let z = end + 2.6 + BEFORE; z < length / 2 - ENTRY; z += ROW) {
    for (const side of [-1, 1]) {
      // As long as the room is wide there, up to the pillars.
      for (let long = Math.min(LONGEST, width / 2 - HALF_AISLE - SIDE); long >= SHORTEST; long -= 0.2) {
        const at = moved(origin, side * (HALF_AISLE + long / 2), 0, z, Math.PI);
        if (!covers(at, -long / 2 - 0.1, long / 2 + 0.1, -0.3, 0.3, (x, pz) => floor.has(x, pz))) continue;
        pew(kit, at, long);
        floor.takeBox(at, -long / 2, long / 2, -0.4, 0.4);
        break;
      }
    }
  }
  for (const side of [-1, 1]) {
    for (const z of [end + 2.4, 0]) {
      const at = moved(origin, side * Math.max(1.6, width / 2 - 0.45), 0, z);
      if (!covers(at, -0.22, 0.22, -0.22, 0.22, (x, pz) => floor.has(x, pz))) continue;
      floorLight(kit, at);
      floor.takeBox(at, -0.2, 0.2, -0.2, 0.2);
      light(side * Math.max(1.6, width / 2 - 0.45), 1.6, z, 0.3);
    }
  }
  return lights;
}
