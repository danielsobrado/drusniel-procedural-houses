import { WORKSHOP_GEOMETRY_TOLERANCE as tolerance } from '../curves/GeometryTolerancePolicy.js';

/** What a path needs of a wall to get a gate through it. Lengths are metres. */
export const PATH_CROSSING_RULE = Object.freeze({
  /** Sine of the least angle between both. A path that runs along a wall wants no doorway. */
  minSlant: Math.max(0.3, tolerance.angle),
  /** Added to the path's own width. */
  sideRoom: 0.22,
  maxWidth: 5,
  /** Wall left between a gate and an open end. */
  endClearance: 0.2,
  /** How far below the wall's foot a deck may lie, and how much wall must rise over it. */
  deckBelow: 0.2,
  deckHeadroom: 0.6,
  threshold: 0.15,
  /** From this height on there is masonry over the gate; a lower wall opens to its top. */
  archedFrom: 2.6,
  maxHeight: 2.8,
  crown: 0.22,
  /** Wall left between two openings. */
  spacing: 0.15,
});

/**
 * The one answer to "does this path get a gate here, and how large". Every path model brings its own
 * curves and passes what it measured where they cross.
 *
 * @returns `{ width, height, bottom, arched }`, or `{ reason }`: `slant`, `wide`, `end` or `height`.
 */
export function pathCrossingGate({ slant, pathWidth, along, wallLength, closed, wallHeight, deck = 0 }) {
  const rule = PATH_CROSSING_RULE;
  if (slant < rule.minSlant) return { reason: 'slant' };
  const width = pathWidth / slant + rule.sideRoom;
  const half = width / 2;
  if (width > rule.maxWidth) return { reason: 'wide' };
  if (!closed && (along - half < rule.endClearance || along + half > wallLength - rule.endClearance)) {
    return { reason: 'end' };
  }
  if (deck < -rule.deckBelow || deck > wallHeight - rule.deckHeadroom) return { reason: 'height' };
  const bottom = Math.max(0, deck - rule.threshold);
  const available = wallHeight - bottom;
  const arched = available >= rule.archedFrom;
  return {
    width,
    bottom,
    arched,
    height: arched ? Math.min(rule.maxHeight, available - rule.crown) : available,
  };
}

/** Metres along a wall between two places on it. */
export function distanceAlongWall(a, b, wallLength, closed) {
  const distance = Math.abs(a - b);
  return closed ? Math.min(distance, wallLength - distance) : distance;
}

/** Whether two openings, `{ along, width }`, leave no wall between them. */
export function openingsClash(a, b, wallLength, closed) {
  return distanceAlongWall(a.along, b.along, wallLength, closed)
    < (a.width + b.width) / 2 + PATH_CROSSING_RULE.spacing;
}
