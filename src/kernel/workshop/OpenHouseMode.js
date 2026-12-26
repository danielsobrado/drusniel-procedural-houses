/**
 * A house to walk into. Inside `withOpenHouse` the generators stand every door open, cut every window through
 * its wall instead of laying it on, and note where each opening is, so that rooms and light can be made from it.
 */
let record = null;

/**
 * @template T
 * @param {() => T} generate
 * @returns {{ result: T, openings: object[] }}
 */
export function withOpenHouse(generate) {
  const previous = record;
  record = [];
  try {
    return { result: generate(), openings: record };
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
  record?.push(opening);
}

/** A design that is shifted after it was built takes its openings along. */
export function shiftOpenings(dx, dz) {
  if (record) for (const opening of record) opening.centre = [opening.centre[0] + dx, opening.centre[1], opening.centre[2] + dz];
}
