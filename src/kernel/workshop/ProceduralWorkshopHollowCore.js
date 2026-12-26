import { beveledBox } from './ProceduralWorkshopGeometry.js';
import { piercedWall } from './village/HouseWallShell.js';

/** Metres of wall inside a core that would be solid in a closed house. */
const WALL = 0.34;
const CEILING = 0.16;
/** Height of the first room's ceiling, where the core is tall enough to have more than one. */
const STOREY = 3.1;

const box = (width, height, depth, position, yaw = 0) => beveledBox({ width, height, depth, position, rotation: [0, yaw, 0], detail: 1, bevelRatio: 0.012 });

const holeOf = ({ width, bottom, springHeight, radius }, at) => ({ u0: at - width / 2, u1: at + width / 2, y0: bottom, y1: bottom + springHeight + radius });

function ceilings(height) {
  return height > STOREY * 1.6 ? [STOREY, height - CEILING / 2] : [height - CEILING / 2];
}

/** A room where a closed house has one solid block. Its openings are all in the front wall, which faces +z. */
export function hollowBox({ width, height, depth, openings }) {
  const inner = depth - WALL * 2;
  const front = piercedWall(-width / 2, width / 2, 0, height, openings.map((opening) => holeOf(opening, opening.centerX)));
  return [
    ...front.map(([u0, u1, y0, y1]) => box(u1 - u0, y1 - y0, WALL, [(u0 + u1) / 2, (y0 + y1) / 2, depth / 2 - WALL / 2])),
    box(width, height, WALL, [0, height / 2, -depth / 2 + WALL / 2]),
    ...[-1, 1].map((side) => box(WALL, height, inner, [side * (width / 2 - WALL / 2), height / 2, 0])),
    ...ceilings(height).map((y) => box(width - WALL * 2, CEILING, inner, [0, y, 0])),
  ];
}

/** The same for a round tower: staves set in a ring, broken round its openings. */
export function hollowDrum({ radius, height, openings, centerX = 0, centerZ = 0, wall = WALL }) {
  const staves = Math.max(20, Math.ceil((Math.PI * 2 * radius) / 0.42)), step = (Math.PI * 2) / staves;
  const middle = radius - wall / 2, width = 2 * radius * Math.tan(step / 2) * 1.01;
  const turned = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  const place = (angle, y) => [centerX + Math.sin(angle) * middle, y, centerZ + Math.cos(angle) * middle];
  const result = [];
  for (let index = 0; index < staves; index += 1) {
    const angle = index * step;
    const holes = openings.map((opening) => holeOf(opening, -turned(angle - (opening.angle ?? 0)) * radius));
    for (const [u0, u1, y0, y1] of piercedWall(-width / 2, width / 2, 0, height, holes)) {
      result.push(box(u1 - u0, y1 - y0, wall, place(angle + (u0 + u1) / 2 / radius, (y0 + y1) / 2), angle));
    }
  }
  const across = (radius - wall * 0.6) * 2;
  // Two squares turned against each other fill a ring's inside closely enough to close it.
  for (const y of ceilings(height)) {
    for (const yaw of [0, Math.PI / 8, Math.PI / 4, (Math.PI * 3) / 8]) {
      result.push(box(across * 0.7072, CEILING, across * 0.7072, [centerX, y + yaw * 0.004, centerZ], yaw));
    }
  }
  return result;
}
