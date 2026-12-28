import { beveledBox } from '../ProceduralWorkshopGeometry.js';
import { isHouseOpen } from '../OpenHouseMode.js';
import { facadePoint } from './HouseFacade.js';

/** Metres kept clear beside and over an open doorway, so the sheet never edges into its reveal. */
const CLEAR = 0.04;

/** What is cut through this wall: the one door the recipe builds standing open, or everything in an open house. */
function cutOpenings(kit, openings) {
  if (isHouseOpen()) return openings;
  const id = kit.recipe.openDoorId;
  return openings.filter(opening => opening.passage || (id && opening.door && opening.componentId === id));
}

/** The parts of a wall's rectangle left round a doorway: beside it on either side, over it, and any sill under it. */
export function shellPieces(start, end, y0, y1, hole) {
  if (!hole) return [[start, end, y0, y1]];
  const left = Math.max(start, hole.u0), right = Math.min(end, hole.u1);
  return [[start, left, y0, y1], [right, end, y0, y1], [left, right, hole.y1, y1], [left, right, y0, hole.y0]]
    .filter(([a, b, bottom, top]) => b - a > 0.02 && top - bottom > 0.02);
}

/** A wall's rectangle less all its holes, as `[u0, u1, y0, y1]`. */
export function piercedWall(u0, u1, y0, y1, holes) {
  return holes.reduce((left, hole) => left.flatMap(([a, b, low, high]) => (
    hole.u1 <= a || hole.u0 >= b || hole.y1 <= low || hole.y0 >= high ? [[a, b, low, high]]
      : shellPieces(a, b, low, high, { ...hole, y0: Math.max(low, hole.y0), y1: Math.min(high, hole.y1) }))), [[u0, u1, y0, y1]]);
}

/**
 * The continuous sheet behind a wall's planks, logs or plaster. Openings are inserts proud of it, except the
 * door standing open: that is cut through, because the room behind it is drawn.
 */
export function wallShell(kit, facade, { start, end, depth, d, openings = [] }) {
  const holes = cutOpenings(kit, openings).map((opening) => {
    const u = facade.length / 2 + opening.centerX, clear = opening.door || opening.passage ? CLEAR : 0;
    return { u0: u - opening.width / 2 - clear, u1: u + opening.width / 2 + clear,
      y0: facade.y0 + opening.bottom, y1: facade.y0 + opening.bottom + opening.springHeight + opening.radius + clear };
  });
  return piercedWall(start, end, facade.y0, facade.y1, holes).map(([a, b, y0, y1]) => beveledBox({
    width: b - a,
    height: y1 - y0,
    depth,
    position: facadePoint(facade, (a + b) / 2, (y0 + y1) / 2, d),
    rotation: [0, facade.yaw, 0],
    detail: 1,
    bevelRatio: 0.02,
  }));
}
