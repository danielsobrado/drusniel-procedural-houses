import { generateHouse, type HouseMesh } from '../../src/library/index';
import { HOUSE_PRESETS, createHouseRecipe } from '../../src/library/presets';
import { Reach } from '../../src/library/interior/reach';
import { createHouseWalkMap } from '../../src/library/walkMap';

export interface Visit {
  readonly id: string;
  readonly mesh: HouseMesh;
  readonly rooms: number;
  readonly reached: number;
  readonly ms: number;
}

/** Walks everywhere a body can get to from the street in the finished house, and says in the middle of which rooms it stood. */
export function roomsReached({ parts, bounds, interior }: HouseMesh): boolean[] {
  const reach = new Reach(createHouseWalkMap({ parts, bounds, interior }), bounds);
  return (interior?.rooms ?? []).map(({ floor, middle: [x, z] }) => {
    for (let dx = -0.4; dx <= 0.4; dx += 0.1) {
      for (let dz = -0.4; dz <= 0.4; dz += 0.1) if (reach.at(x + dx, z + dz).some((foot) => Math.abs(foot - floor) < 0.35)) return true;
    }
    return false;
  });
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
