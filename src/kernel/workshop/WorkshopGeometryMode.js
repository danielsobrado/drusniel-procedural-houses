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
