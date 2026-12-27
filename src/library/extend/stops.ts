import { RULES, type HouseExtension } from './edits';
import { isAcross, type Host } from './hosts';
import { conflictOf, labelOf, mostRise, topOf } from './rules';

type Triple = readonly [number, number, number];
type Measure = 'width' | 'depth' | 'place' | 'ridge';

/** A value at which a part meets something of the house: a pull that comes near is taken there. */
export interface PartStop {
  readonly value: number;
  /** What it meets, to stand behind the size. */
  readonly label: string;
  /** Where they meet, in the frame of the house. */
  readonly line: readonly [Triple, Triple];
}

const WINDOW = 'A window above it needs its light.';
/** Down to the centimetre, so that nothing is a hair too high. */
const down = (value: number): number => Math.floor(value * 100 + 1e-6) / 100;
const near = (value: number): number => Math.round(value * 100) / 100;

/** Rise over run of the steepest side of the house's roof, or null for a flat or a round one. */
function pitchOf(host: Host): number | null {
  let steepest = 0;
  for (const side of host.sides) {
    const face = (isAcross(side) ? host.depth : host.width) / 2;
    const way = side === 'front' || side === 'right' ? 1 : -1;
    const at = (inwards: number): number | null => {
      const out = way * (face - inwards);
      return isAcross(side) ? host.roofAt(host.width * 0.2, out) : host.roofAt(out, host.depth * 0.2);
    };
    const [low, high] = [at(0.3), at(0.8)];
    if (low !== null && high !== null) steepest = Math.max(steepest, (high - low) / 0.5);
  }
  return steepest > 0.2 && steepest < 3 ? steepest : null;
}

/** What a measure of an extension can be joined to. Only what can be built is offered. */
export function stopsOf(host: Host, extension: HouseExtension, standing: readonly HouseExtension[], place: (along: number, away: number, y: number) => Triple): Readonly<Record<Measure, readonly PartStop[]>> {
  const { id, kind, side, at, width, depth } = extension;
  const [top, eaves, reach] = [topOf(host, extension), host.tops.at(-1)!, host.reach(side)];
  const others = standing.filter((other) => other.id !== id && other.host === host.id);
  const beside = others.filter((other) => other.side === side);
  const made: Record<Measure, PartStop[]> = { width: [], depth: [], place: [], ridge: [] };
  const offer = (measure: Measure, change: (value: number) => HouseExtension, value: number, label: string, line: readonly [Triple, Triple]): void => {
    if (made[measure].some((stop) => Math.abs(stop.value - value) < 0.005) || conflictOf(host, change(value), standing)) return;
    made[measure].push({ value, label, line });
  };

  const rise = (value: number): HouseExtension => ({ ...extension, rise: value });
  const ridge = (value: number, label: string): void => offer('ridge', rise, value, label, [place(at, depth + 0.4, top + value), place(at, kind === 'wing' ? -1.2 : -0.1, top + value)]);
  const most = mostRise(host, extension);
  if (most.why) ridge(down(most.rise), most.why === WINDOW ? 'under the window' : top > eaves - 0.05 ? 'under the ridge of the house' : 'under the eaves');
  for (const other of others) ridge(near(topOf(host, other) + other.rise - top), `level with ${labelOf(other)}`);
  const pitch = kind === 'wing' ? pitchOf(host) : null;
  if (pitch) ridge(near((pitch * width) / 2), 'as steep as the house');

  const upright = (along: number): readonly [Triple, Triple] => [place(along, 0.03, 0), place(along, 0.03, eaves)];
  const left = at - width / 2;
  offer('width', (value) => ({ ...extension, width: value, at: at + (value - width) / 2 }), down(reach - left), 'to the corner of the house', upright(reach));

  const move = (value: number): HouseExtension => ({ ...extension, at: value });
  offer('place', move, 0, 'in the middle of the wall', upright(0));
  const end = down(reach - width / 2);
  offer('place', move, end, 'at the corner of the house', upright(reach));
  offer('place', move, -end, 'at the corner of the house', upright(-reach));
  for (const { side: wall, along, door, y0 } of host.openings) {
    if (wall === side && (door || y0 > top - 0.4)) offer('place', move, near(along), door ? 'in line with the door' : 'in line with the window', upright(along));
  }
  for (const other of beside) offer('depth', (value) => ({ ...extension, depth: value }), other.depth, `as long as ${labelOf(other)}`, [place(at, other.depth, 0.05), place(other.at, other.depth, 0.05)]);
  return made;
}

/** Metres from which a pull is taken to a stop. */
export const JOINS = RULES.joins;
