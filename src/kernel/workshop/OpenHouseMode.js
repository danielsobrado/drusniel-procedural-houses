/**
 * A house to walk into. Inside `withOpenHouse` the generators stand every door open, cut every window through
 * its wall instead of laying it on, and note where each opening is, so that rooms and light can be made from it.
 */
let record = null;

/**
 * @template T
 * @param {() => T} generate
 * @returns {{ result: T, openings: object[], flues: number[][], fires: object[] }} `flues` are its chimneys: x and z in plan, and the height of the mouth
 */
export function withOpenHouse(generate) {
  return noting(true, generate);
}

/** Builds a shut house, and notes its chimneys too. */
export function withShutHouse(generate) {
  return noting(false, generate);
}

function noting(open, generate) {
  const previous = record;
  record = { open, openings: [], flues: [], fires: [] };
  try {
    const result = generate();
    return { result, openings: record.openings, flues: record.flues, fires: record.fires };
  } finally {
    record = previous;
  }
}

export const isHouseOpen = () => record?.open === true;

/**
 * @param {{ kind: 'door' | 'window' | 'arch', centre: number[], normal: number[], width: number, height: number, depth: number }} opening
 *   `centre` is the middle of the hole's foot in the wall's plane, `normal` points out of the house in plan
 */
export function noteOpening(opening) {
  record?.openings.push(opening);
}

/** Notes where a chimney stands and ends, so that a hearth can be put under it and smoke over it. */
export function noteFlue(x, z, top) {
  record?.flues.push([x, z, top]);
}

/** Notes what burns or smokes in the open. `size` is 1 for a torch and 0 for smoke alone; `color` is linear light, or null for a common flame. */
export function noteFire(x, y, z, { size, smoke, open, color }) {
  record?.fires.push({ x, y, z, size, smoke, open, color });
}

/** A design that is shifted after it was built takes its openings along. */
export function shiftOpenings(dx, dz) {
  if (!record) return;
  for (const opening of record.openings) opening.centre = [opening.centre[0] + dx, opening.centre[1], opening.centre[2] + dz];
  for (const fire of record.fires) {
    fire.x += dx;
    fire.z += dz;
  }
  for (const flue of record.flues) {
    flue[0] += dx;
    flue[1] += dz;
  }
}
