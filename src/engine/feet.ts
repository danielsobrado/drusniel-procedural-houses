import type { Footprint } from '../library/index';
import { intoFrame, outOfFrame } from './walkGround';

/** Something that stands on the ground at a place. */
export interface Standing {
  readonly footprint: Footprint;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

const reachOf = ({ x0, z0, columns, rows, step }: Footprint): number =>
  Math.hypot(Math.max(-x0, x0 + columns * step), Math.max(-z0, z0 + rows * step));

/** Metres from a place to the nearest foot; Infinity when none is near. */
export function distanceToFeet(standing: readonly Standing[]): (x: number, z: number) => number {
  const known = standing.map((one) => ({ one, reach: reachOf(one.footprint) }));
  return (x, z) => {
    let nearest = Infinity;
    for (const { one, reach } of known) {
      if (Math.abs(one.x - x) > reach || Math.abs(one.z - z) > reach) continue;
      const [lx, lz] = intoFrame(one, x, z);
      nearest = Math.min(nearest, one.footprint.at(lx, lz));
    }
    return nearest;
  };
}

/** Wears the ground round every foot, `wide` metres out. */
export function wearFeet(context: CanvasRenderingContext2D, standing: readonly Standing[], wide: number): void {
  for (const { footprint: { x0, z0, step, columns, rows, distances }, x, z, yaw } of standing) {
    context.save();
    context.translate(x, z);
    context.rotate(-yaw);
    for (let row = 0; row < rows; row += 1) {
      let start = -1;
      for (let column = 0; column <= columns; column += 1) {
        const worn = column < columns && (distances[row * columns + column] as number) < wide;
        if (worn && start < 0) start = column;
        if (!worn && start >= 0) {
          context.fillRect(x0 + start * step, z0 + row * step, (column - start) * step, step * 1.3);
          start = -1;
        }
      }
    }
    context.restore();
  }
}

/** Places close to the feet, where grass is left standing because nobody treads or mows there. */
export function placesAtFeet(standing: readonly Standing[], most: number, random: () => number): [number, number][] {
  const all: [number, number][] = [];
  for (const one of standing) {
    const { x0, z0, step, columns, rows, distances } = one.footprint;
    for (let cell = 0; cell < columns * rows; cell += 1) {
      const away = distances[cell] as number;
      if (away < 0.08 || away > 0.42 || random() > 0.62) continue;
      all.push(outOfFrame(one, x0 + (cell % columns + random() - 0.5) * step, z0 + (Math.floor(cell / columns) + random() - 0.5) * step));
    }
  }
  while (all.length > most) all.splice(Math.floor(random() * all.length), 1 + Math.floor(all.length / most / 2));
  return all;
}
