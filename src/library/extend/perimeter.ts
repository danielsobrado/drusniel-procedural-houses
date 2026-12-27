import type { HouseSide } from './edits';

/** The plan of a volume with rounded corners, between the middles of its walls. */
export interface Plan {
  readonly width: number;
  readonly depth: number;
  readonly cornerRadius: number;
}

export interface Place {
  /** Null at a rounded corner. */
  readonly side: HouseSide | null;
  /** Along the wall from its middle: to the right for front and back, to the front for left and right. */
  readonly along: number;
}

const lengths = ({ width, depth, cornerRadius }: Plan): { across: number; down: number; corner: number; round: number } => {
  const radius = Math.min(cornerRadius, width * 0.49, depth * 0.49);
  const [across, down, corner] = [width - 2 * radius, depth - 2 * radius, (Math.PI * radius) / 2];
  return { across, down, corner, round: 2 * (across + down) + 4 * corner };
};

/** Walls as the outline runs: from the back left corner along the back, then right, front and left. `way` is 1 where it runs with `along`. */
function runs(plan: Plan): { side: HouseSide; from: number; length: number; way: 1 | -1 }[] {
  const { across, down, corner } = lengths(plan);
  return [
    { side: 'back', from: 0, length: across, way: 1 }, { side: 'right', from: across + corner, length: down, way: 1 },
    { side: 'front', from: across + down + 2 * corner, length: across, way: -1 }, { side: 'left', from: 2 * across + down + 3 * corner, length: down, way: -1 }
  ];
}

/** Which wall a share of the outline falls on, and where. */
export function placeOf(plan: Plan, share: number): Place {
  const at = share * lengths(plan).round;
  const run = runs(plan).find(({ from, length }) => at >= from - 1e-6 && at <= from + length + 1e-6);
  return run ? { side: run.side, along: run.way * (at - run.from - run.length / 2) } : { side: null, along: 0 };
}

/** The share of the outline at a place on a wall. */
export function shareAt(plan: Plan, side: HouseSide, along: number): number {
  const run = runs(plan).find((entry) => entry.side === side)!;
  return (run.from + run.length / 2 + run.way * along) / lengths(plan).round;
}

/** The straight stretch of a wall. */
export const straight = (plan: Plan, side: HouseSide): number => (side === 'front' || side === 'back' ? lengths(plan).across : lengths(plan).down);
