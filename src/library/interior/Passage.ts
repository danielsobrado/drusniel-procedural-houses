import type { CutPart, Place } from './CutPart';
import type { RoomPlan } from './RoomPlan';

type Triangle = readonly [number, number, number];

/** Metres beside and over an opening that its jambs and its arch reach. */
const JAMB = 0.5;
const OVER = 0.5;
const TOUCHING = 0.004;

/** A door or an arch that leads out: the street's light ends in the middle of its wall. */
export class Passage {
  public constructor(
    public readonly room: number,
    private readonly centre: Place,
    private readonly normal: readonly [number, number],
    private readonly width: number,
    private readonly height: number,
    private readonly depth: number
  ) {}

  /** The passages of all rooms, without the doors from one to another. */
  public static of(plans: readonly RoomPlan[]): Passage[] {
    return plans.flatMap(({ openings }, room) => openings.filter(({ kind, centre, normal, depth }) => {
      const beyond = [0.3, 0.6].map((by) => [centre[0] + normal[0] * (depth / 2 + by), centre[2] + normal[1] * (depth / 2 + by)] as const);
      return kind !== 'window' && !plans.some((plan) => Math.abs(plan.floor - centre[1]) < 1 && beyond.some(([x, z]) => plan.has(x, z)));
    }).map(({ centre, normal, width, height, depth }) => new Passage(room, centre, normal, width, height, depth)));
  }

  /** Metres before the middle of the wall, less than nothing behind it. */
  public before([x, , z]: Place): number {
    return (x - this.centre[0]) * this.normal[0] + (z - this.centre[2]) * this.normal[1];
  }

  /** Whether a place is under its sill or over its head: that may be the wall of the room below or above. */
  public past([, y]: Place): boolean {
    return y < this.centre[1] || y > this.centre[1] + this.height;
  }

  /** Whether a place lies in the thickness of the wall, within the opening or its frame. */
  public holds(place: Place): boolean {
    const [x, y, z] = place;
    const along = (x - this.centre[0]) * -this.normal[1] + (z - this.centre[2]) * this.normal[0];
    return Math.abs(along) < this.width / 2 + JAMB && y > this.centre[1] - 0.3 && y < this.centre[1] + this.height + OVER && Math.abs(this.before(place)) < this.depth / 2 + 0.12;
  }

  /** The pieces of a triangle on both sides of the middle, or null when it lies on one. */
  public split(pieces: CutPart, triangle: Triangle): readonly Triangle[] | null {
    return splitWhere(pieces, triangle, (place) => this.before(place));
  }
}

/** The pieces of a triangle on both sides of a plane, or null when it lies on one. `before` tells how far a place is from the plane. */
export function splitWhere(pieces: CutPart, triangle: Triangle, before: (place: Place) => number): readonly Triangle[] | null {
  const far = triangle.map((vertex) => before(pieces.at(vertex)));
  if (Math.min(...far) > -TOUCHING || Math.max(...far) < TOUCHING) return null;
  // The corner that is alone on its side comes first.
  const lone = [0, 1, 2].find((k) => (far[k]! > 0) !== (far[(k + 1) % 3]! > 0) && (far[k]! > 0) !== (far[(k + 2) % 3]! > 0));
  if (lone === undefined) return null;
  const [a, b, c] = [triangle[lone]!, triangle[(lone + 1) % 3]!, triangle[(lone + 2) % 3]!];
  const share = (to: number): number => far[lone]! / (far[lone]! - far[to]!);
  const [ab, ac] = [pieces.between(a, b, share((lone + 1) % 3)), pieces.between(a, c, share((lone + 2) % 3))];
  return [[a, ab, ac], [ab, b, c], [ab, c, ac]];
}
