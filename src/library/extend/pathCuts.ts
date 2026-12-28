import type { HouseRecipe } from '../HouseRecipe';
import { clamp, normalizeHouseEdits, RULES, type HouseCut, type HouseEditsInput, type HouseSide } from './edits';
import { stretched } from './editHouse';
import { BUTTRESS, intoHost, isAcross, wallLength, type Host } from './hosts';

/** A path over the ground, in the frame of the finished house. */
export interface PathLine {
  readonly width: number;
  readonly points: readonly { readonly x: number; readonly z: number }[];
}

const SIDES: readonly HouseSide[] = ['front', 'back', 'left', 'right'];
/** A raised floor has steps, and a path does not climb them. */
const LOW = 0.35;
const REACH = 0.6;

/** A path ends before the wall it leads to: its ends are taken a step further. */
function reaching(points: PathLine['points']): PathLine['points'] {
  if (points.length < 2) return points;
  const on = (end: number, next: number): { x: number; z: number } => {
    const [a, b] = [points.at(end)!, points.at(next)!];
    const far = Math.hypot(a.x - b.x, a.z - b.z) || 1;
    return { x: a.x + ((a.x - b.x) / far) * REACH, z: a.z + ((a.z - b.z) / far) * REACH };
  };
  return [on(0, 1), ...points, on(-1, -2)];
}

/** Where a line crosses a wall: how far along it, and how squarely. */
function crossings(host: Host, side: HouseSide, { points }: PathLine): { readonly along: number; readonly slant: number }[] {
  const across = isAcross(side);
  const face = ((side === 'front' || side === 'right' ? 1 : -1) * (across ? host.depth : host.width)) / 2;
  const line = reaching(points).map(({ x, z }) => { const [u, v] = intoHost(host, x, z); return across ? [u, v] as const : [v, u] as const; });
  return line.slice(1).flatMap(([u1, v1], index) => {
    const [u0, v0] = line[index]!;
    if ((v0 - face) * (v1 - face) >= 0) return [];
    return [{ along: u0 + ((u1 - u0) * (face - v0)) / (v1 - v0), slant: Math.abs(v1 - v0) / (Math.hypot(u1 - u0, v1 - v0) || 1) }];
  });
}

/** What stands so near before a stretch of wall that nobody gets in there. */
const barred = (host: Host, side: HouseSide, from: number, to: number): boolean => host.blocks.some(({ what, way, x0, x1, z0, z1, y0, y1 }) => {
  if (way || what === BUTTRESS || y0 > 1.6 || y1 < 0.3) return false;
  const face = (isAcross(side) ? host.depth : host.width) / 2;
  const [near, far, low, high] = isAcross(side) ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
  const [first, last] = side === 'front' || side === 'right' ? [near, far] : [-far, -near];
  return last > face + 0.05 && first < face + 0.6 && low < to && high > from;
});

/** One door for a narrow path, and as many arches side by side as a wide one takes. */
function openedBy(host: Host, side: HouseSide, along: number, wide: number, name: string): HouseCut[] {
  const { door, arch, pier, corner, height: [least, most], over } = RULES.passage;
  const half = wallLength(host, side) / 2 - corner;
  const reach = Math.min(half, host.reach(side) + RULES.corner - corner);
  const height = Math.min(most!, host.tops[0]! - over);
  const width = Math.min(wide, reach * 2);
  if (height < least! || width < 0.7 || Math.abs(along) > reach + 0.4) return [];
  const at = clamp(along, [width / 2 - reach, reach - width / 2]);
  if (barred(host, side, at - width / 2, at + width / 2)) return [];
  const one = { host: host.id, side };
  if (width <= door) return [{ ...one, id: name, kind: 'door', at, width: Math.min(width, 1.4), height: Math.min(height, 2.2) }];
  const count = Math.max(1, Math.round((width + pier) / (arch + pier)));
  const each = (width - pier * (count - 1)) / count;
  return Array.from({ length: count }, (_, index) => ({ ...one, id: `${name}-${index + 1}`, kind: 'arch' as const, at: at - width / 2 + each / 2 + index * (each + pier), width: each, height }));
}

const round = (value: number): number => Number(value.toFixed(3));

/** The doorways that paths open in the walls of a house, given as it was designed together with its edits. A path that comes to a door it fits through leaves it. */
export function pathCuts(recipe: HouseRecipe, input: HouseEditsInput, paths: readonly PathLine[]): readonly HouseCut[] {
  if (paths.length === 0) return [];
  const { cuts: _cuts, ...edits } = normalizeHouseEdits(input);
  const made: HouseCut[] = [];
  for (const host of stretched(recipe, edits).hosts) {
    if (!host.opens || host.floor > LOW) continue;
    paths.forEach((path, number) => SIDES.filter((side) => host.sides.includes(side)).forEach((side) => crossings(host, side, path).forEach(({ along, slant }, turn) => {
      if (slant < RULES.passage.slant) return;
      const wide = path.width / slant + RULES.passage.side;
      if (host.openings.some((opening) => opening.door && opening.side === side && opening.y0 < 0.3 && Math.abs(opening.along - along) < (opening.width + path.width) / 2 && wide <= RULES.passage.door)) return;
      const cuts = openedBy(host, side, along, wide, `path-${number + 1}-${side}-${turn + 1}`);
      const clash = (cut: HouseCut): boolean => made.some((other) => other.host === cut.host && other.side === cut.side && Math.abs(other.at - cut.at) < (other.width + cut.width) / 2 + 0.15);
      // Two paths may share a doorway.
      made.push(...cuts.filter((cut) => !clash(cut)).map((cut) => ({ ...cut, at: round(cut.at), width: round(cut.width), height: round(cut.height) })));
    })));
  }
  return made;
}
