/**
 * Geometry without its materials: what a worker needs. Inside `withGeometryOnly` the generators
 * get plain stand-ins that carry only what decides geometry, so no texture is synthesised.
 */
let active = false;

/** @template T @param {() => T} generate @returns {T} */
export function withGeometryOnly(generate) {
  const previous = active;
  active = true;
  try {
    return generate();
  } finally {
    active = previous;
  }
}

export const isGeometryOnly = () => active;

let distant = false;

/** @template T @param {boolean} enabled @param {() => T} generate @returns {T} */
export function withDistanceBake(enabled, generate) {
  const previous = distant;
  distant = enabled;
  try {
    return generate();
  } finally {
    distant = previous;
  }
}

export const distanceBake = () => distant;

let street = false;

/**
 * Builds for a street of houses while `generate` runs, whatever the recipe's detail: roofs are laid in courses instead of
 * single tiles, and field stones are bevelled blocks instead of hand-cut ones. Dressed stones, beams and openings stay whole.
 * @template T @param {() => T} generate @returns {T}
 */
export function withStreetDetail(generate) {
  const previous = street;
  street = true;
  try {
    return generate();
  } finally {
    street = previous;
  }
}

export const isStreetDetail = () => street;

let shell = false;

/**
 * Builds a castle for the far distance while `generate` runs: walls as plain faces, merlons as blocks, and a door or a window as one face.
 * @template T @param {boolean} enabled @param {() => T} generate @returns {T}
 */
export function withShell(enabled, generate) {
  const previous = shell;
  shell = enabled;
  try {
    return generate();
  } finally {
    shell = previous;
  }
}

export const isShell = () => shell;
