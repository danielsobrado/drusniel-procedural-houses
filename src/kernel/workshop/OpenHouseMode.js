/**
 * A house to walk into. Inside `withOpenHouse` the generators stand every door open, cut every window through
 * its wall instead of laying it on, and note where each opening is, so that rooms and light can be made from it.
 */
let record = null;

/**
 * @template T
 * @param {() => T} generate
 * @returns {{ result: T, openings: object[], flues: number[][] }} `flues` are the middles of its chimneys in plan
 */
export function withOpenHouse(generate) {
  const previous = record;
  record = { openings: [], flues: [] };
  try {
    return { result: generate(), ...record };
  } finally {
    record = previous;
  }
}

export const isHouseOpen = () => record !== null;

/**
 * @param {{ kind: 'door' | 'window' | 'arch', centre: number[], normal: number[], width: number, height: number, depth: number }} opening
 *   `centre` is the middle of the hole's foot in the wall's plane, `normal` points out of the house in plan
 */
export function noteOpening(opening) {
  record?.openings.push(opening);
}

/** Notes where a chimney stands, so that a hearth can be put under it. */
export function noteFlue(x, z) {
  record?.flues.push([x, z]);
}

/** A design that is shifted after it was built takes its openings along. */
export function shiftOpenings(dx, dz) {
  if (!record) return;
  for (const opening of record.openings) opening.centre = [opening.centre[0] + dx, opening.centre[1], opening.centre[2] + dz];
  for (const flue of record.flues) {
    flue[0] += dx;
    flue[1] += dz;
  }
}
