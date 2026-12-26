import { generateHouse, type HouseMesh } from '../../src/library/index';
import { HOUSE_PRESETS, createHouseRecipe } from '../../src/library/presets';
import { HOUSE_STEP, createHouseWalkMap } from '../../src/library/walkMap';

const RADIUS = 0.28;
const CELL = 0.12;

export interface Visit {
  readonly id: string;
  readonly mesh: HouseMesh;
  readonly rooms: number;
  readonly reached: number;
  readonly ms: number;
}

/** Walks everywhere a body can get to from the street, and says which rooms it came through. */
export function roomsReached({ parts, bounds, interior }: HouseMesh): boolean[] {
  const walk = createHouseWalkMap({ parts, bounds, interior });
  const [x0, z0] = [bounds.min[0] - 0.8, bounds.min[2] - 0.8];
  const columns = Math.ceil((bounds.max[0] + 0.8 - x0) / CELL);
  const rows = Math.ceil((bounds.max[2] + 0.8 - z0) / CELL);
  const foot = new Float32Array(columns * rows).fill(-1);
  const seen = (interior?.rooms ?? []).map(() => false);
  const stack: number[] = [];
  const enter = (cell: number, from: number): void => {
    const [x, z] = [x0 + ((cell % columns) + 0.5) * CELL, z0 + (Math.floor(cell / columns) + 0.5) * CELL];
    const level = Math.max(0, walk.floorUnder(x, z, from + HOUSE_STEP) ?? 0);
    const before = foot[cell] as number;
    // A higher way through the same place, such as a stair over a cellar, is tried as well.
    if (before >= level - 0.2) return;
    const [kx, kz] = walk.keepOut(x, z, level, RADIUS);
    if (Math.hypot(kx - x, kz - z) > 0.05) return;
    foot[cell] = level;
    stack.push(cell);
    interior?.rooms.forEach((room, index) => {
      if (Math.abs(level - room.floor) < 0.35 && Math.hypot(room.middle[0] - x, room.middle[1] - z) < 0.45) seen[index] = true;
    });
  };
  enter(0, 0);
  while (stack.length > 0) {
    const cell = stack.pop() as number;
    const level = foot[cell] as number;
    const column = cell % columns;
    if (column > 0) enter(cell - 1, level);
    if (column < columns - 1) enter(cell + 1, level);
    if (cell >= columns) enter(cell - columns, level);
    if (cell < columns * (rows - 1)) enter(cell + columns, level);
  }
  return seen;
}

/** One share of all designs. */
export function* visitShare(share: number, of: number, ids: readonly string[] = HOUSE_PRESETS.map(({ id }) => id)): Generator<Visit> {
  for (const [index, id] of ids.entries()) {
    if (index % of !== share) continue;
    const start = performance.now();
    const mesh = generateHouse(createHouseRecipe(id), { interior: true });
    const ms = performance.now() - start;
    const reached = roomsReached(mesh);
    yield { id, mesh, rooms: reached.length, reached: reached.filter(Boolean).length, ms };
  }
}
