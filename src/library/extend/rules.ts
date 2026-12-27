import { clamp, RULES, snap, type ExtensionKind, type HouseExtension, type HouseSide } from './edits';
import { layPosts, POST, underBeams, waysOut } from '../../kernel/workshop/village/PostLayout.js';
import { before, isAcross, wallLength, type Block, type Host } from './hosts';

/** What an edit came to: as it was asked for, or the nearest that can be built and why. */
export interface Fitted {
  /** Null when there is no room for it at all. */
  readonly extension: HouseExtension | null;
  /** What was in the way of the edit that was asked for. */
  readonly conflict: string | null;
}

/** Deck and rafters under the surface of a roof. */
const ROOF = 0.14;
const SLACK = 1e-6;

export const topOf = (host: Host, { kind, storeys, height }: HouseExtension): number => (kind === 'lean-to' ? height : host.tops[Math.min(storeys, host.tops.length) - 1]!);

/** Whether an extension on posts has a room over them, and not just a roof. */
export const hasRoom = ({ kind, storeys, posts }: HouseExtension): boolean => !posts || (kind === 'wing' && storeys > 1);

/** The height its posts have to carry: the floor of the room over them, or the foot of the roof. */
const carried = (host: Host, extension: HouseExtension): number => (extension.kind === 'lean-to' ? extension.height : host.tops[0]!);

/** The lowest part of an extension over the wall it stands against: what is below is seen, and walked through. */
export function overWall(host: Host, extension: HouseExtension): number {
  if (!extension.posts) return 0;
  return extension.kind === 'lean-to' ? extension.height + extension.rise - 0.25 : underBeams(carried(host, extension), hasRoom(extension));
}

/** Its posts from the left end of its wall and out from it, or null when they would stand in somebody's way. */
export function postsOf(host: Host, extension: HouseExtension): [number, number][] | null {
  const { side, at, width, depth } = extension;
  const doors = host.openings.filter((opening) => opening.door && opening.side === side && opening.y0 < 0.6);
  const face = (isAcross(side) ? host.depth : host.width) / 2;
  const out = side === 'front' || side === 'right' ? 1 : -1;
  const paths = host.blocks.filter(({ way, y1 }) => way && y1 < 0.6).map(({ x0, x1, z0, z1 }) => {
    const [a0, a1, n0, n1] = isAcross(side) ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
    return { u0: a0 - at + width / 2, u1: a1 - at + width / 2, v0: Math.min(out * n0, out * n1) - face, v1: Math.max(out * n0, out * n1) - face };
  });
  return layPosts(width, depth, [...waysOut(doors, extension), ...paths]) as [number, number][] | null;
}

/** The ground an extension covers, in the frame of its host. */
export const groundOf = (host: Pick<Host, 'width' | 'depth'>, { side, at, width, depth }: HouseExtension): Omit<Block, 'what' | 'y0' | 'y1'> => before(host, side, at - width / 2, at + width / 2, depth);

/** The height of the house's roof over a wall, `out` metres before it. */
function eaveAt(host: Host, side: HouseSide, along: number, out: number): number | null {
  const { x0, x1, z0, z1 } = before(host, side, along, along, out);
  const far = side === 'front' || side === 'right' ? 1 : 0;
  return isAcross(side) ? host.roofAt(along, far ? z1 : z0) : host.roofAt(far ? x1 : x0, along);
}

/** How high the roof of an extension may rise over its walls, and what is above it. */
export function mostRise(host: Host, extension: HouseExtension): { readonly rise: number; readonly why: string } {
  const { kind, side, at, width, depth } = extension;
  const [top, eaves] = [topOf(host, extension), host.tops.at(-1)!];
  let [rise, why] = [RULES.kinds[kind].rise[1] as number, ''];
  const under = (limit: number, reason: string): void => { if (limit < rise) [rise, why] = [limit, reason]; };
  const leans = kind === 'lean-to';
  if (!leans && top > eaves - 0.05) {
    under(host.ridge - RULES.ridge - top, host.ridge < eaves + 0.1 ? 'The house has a flat roof, and no ridge can run into it.' : 'Its ridge stays under that of the house.');
    return { rise, why };
  }
  // Where the wall draws back the roof runs on up to it.
  const drawn = host.setBack(side, at - width / 2, at + width / 2, top + (leans ? rise : 0));
  const slope = leans ? 1 + drawn / depth : 1;
  under((eaves - 0.05 - top) / slope, 'It stays under the eaves.');
  if (host.broken) under((host.broken(side, at - width / 2, at + width / 2) - 0.1 - top) / slope, 'The wall is broken there.');
  if (!host.merges) {
    for (let out = 0; out <= 1; out += 0.1) {
      const over = eaveAt(host, side, at, out);
      // A lean-to falls away from the wall, and the eaves with it.
      if (over !== null && (!leans || out < depth - 0.1)) under((over - ROOF - RULES.under - top) / (leans ? 1 - out / depth : 1), 'It stays under the eaves.');
    }
  }
  for (const { side: wall, along, width: size, y0, door } of host.openings) {
    if (!leans || wall !== side || door || y0 < top - 0.4 || Math.abs(along - at) > (size + width) / 2 + 0.1) continue;
    under(y0 - RULES.under - top, 'A window above it needs its light.');
  }
  return { rise, why };
}

/** The least width of a kind of extension on a house. */
export const narrowest = (host: Pick<Host, 'least'>, kind: ExtensionKind): number => Math.max(host.least, RULES.kinds[kind].width[0]!);

const meets = (a: Omit<Block, 'what' | 'y0' | 'y1'>, b: Omit<Block, 'what' | 'y0' | 'y1'>, apart = 0): boolean =>
  a.x0 < b.x1 + apart - SLACK && a.x1 > b.x0 - apart + SLACK && a.z0 < b.z1 + apart - SLACK && a.z1 > b.z0 - apart + SLACK;

/** What an extension breaks where it stands, but for the height of its roof. Null when nothing. */
function conflictOn(host: Host, extension: HouseExtension, others: readonly HouseExtension[]): string | null {
  const { kind, side, at, width, depth, storeys } = extension;
  const { width: widths, depth: depths, label } = RULES.kinds[kind];
  if (!host.sides.includes(side)) return 'There is no wall on that side.';
  const narrow = narrowest(host, kind);
  if (width < narrow - SLACK) return `A ${label.toLowerCase()} is at least ${narrow} m wide.`;
  if (width > widths[1]! + SLACK) return `A ${label.toLowerCase()} is at most ${widths[1]} m wide.`;
  if (depth < depths[0]! - SLACK) return `A ${label.toLowerCase()} is at least ${depths[0]} m deep.`;
  if (depth > depths[1]! + SLACK) return `A ${label.toLowerCase()} is at most ${depths[1]} m deep.`;
  if (storeys > host.tops.length) return 'It is no taller than the house.';
  if (Math.abs(at) + width / 2 > host.reach(side) + SLACK) return host.reach(side) < wallLength(host, side) / 2 - RULES.corner - SLACK ? 'The wall curves away there.' : 'The wall ends there.';
  if (extension.posts && host.floor > 0) return 'The house stands above the ground: what is built on to it is carried already.';
  const ground = groundOf(host, extension);
  const top = topOf(host, extension) + extension.rise;
  // What stands on the roof is only in the way of a roof that runs up to it.
  const roof = kind === 'wing' && storeys === host.tops.length ? before(host, side, at - width / 2, at + width / 2, -Math.min(1.6, (isAcross(side) ? host.depth : host.width) / 3)) : null;
  if (extension.posts && underBeams(carried(host, extension), hasRoom(extension)) < POST.head - SLACK) return 'Its beams would hang too low to walk under.';
  const over = overWall(host, extension);
  for (const block of host.blocks) {
    if (block.way && block.y1 <= over) continue;
    // Below a raised floor there is only what the posts would run through.
    const below = block.y1 <= 0.1 && host.floor > 0;
    if (below ? !block.way && block.y1 < -0.3 && block.y1 > 0.3 - host.floor && meets(ground, block) : block.y0 < top && block.y1 > 0.02 && meets(ground, block)) return `${block.what} is in the way.`;
    if (roof && block.y0 >= host.tops.at(-1)! - 1.2 && meets(roof, block)) return `${block.what} is in the way.`;
  }
  if (extension.posts && !postsOf(host, extension)) return `Its posts would stand in the way${host.blocks.some(({ way, y1, ...box }) => way && y1 < 0.6 && meets(ground, box)) ? ' on the path' : ' of the door'}.`;
  const near = others.find((other) => other.id !== extension.id && other.host === host.id && meets(ground, groundOf(host, other), RULES.corner));
  return near ? `${labelOf(near)} is in the way.` : null;
}

export const labelOf = ({ kind, id, posts, storeys }: Pick<HouseExtension, 'kind' | 'id'> & Partial<HouseExtension>): string => `${posts && kind === 'wing' && storeys === 1 ? 'Porch' : RULES.kinds[kind].label} ${/\d+$/u.exec(id)?.[0] ?? ''}`.trim();

/** The same extension with a roof that fits, or the reason why none does. */
function roofed(host: Host, extension: HouseExtension): { readonly extension: HouseExtension | null; readonly why: string | null } {
  const [least, most] = RULES.kinds[extension.kind].rise as [number, number];
  const { rise: high, why } = mostRise(host, extension);
  if (high < least - SLACK) return { extension: null, why };
  const rise = Math.min(high, Math.max(least, extension.rise));
  if (Math.abs(rise - extension.rise) < SLACK) return { extension, why: null };
  return { extension: { ...extension, rise: Math.max(least, Math.floor(rise * 100 + SLACK) / 100) }, why: extension.rise < least ? 'A flatter roof would let the rain in.' : why || `Its roof rises at most ${most} m.` };
}

/** What stops an edit, or null when it can be built as it is. */
export function conflictOf(host: Host, extension: HouseExtension, others: readonly HouseExtension[]): string | null {
  return conflictOn(host, extension, others) ?? roofed(host, extension).why;
}

/** The nearest extension that can be built on the same wall. */
export function fitExtension(host: Host, asked: HouseExtension, others: readonly HouseExtension[]): Fitted {
  const conflict = conflictOf(host, asked, others);
  if (!conflict) return { extension: asked, conflict: null };
  const { width: [, widest], depth: depths } = RULES.kinds[asked.kind];
  const narrow = narrowest(host, asked.kind);
  const half = host.reach(asked.side);
  let best: HouseExtension | null = null;
  let least = Infinity;
  const [depth, width] = [clamp(asked.depth, depths), clamp(asked.width, [narrow, widest!])];
  for (let d = depth; d >= depths[0]! - SLACK; d = snap(d - 2 * RULES.snap)) {
    for (let w = width; w >= narrow - SLACK; w = snap(w - 2 * RULES.snap)) {
      const cost = Math.abs(d - asked.depth) + Math.abs(w - asked.width);
      if (cost >= least) break;
      const reach = half - w / 2;
      for (let off = 0; cost + off < least && off <= 2 * half; off = snap(off + RULES.snap)) {
        for (const at of off === 0 ? [asked.at] : [asked.at - off, asked.at + off]) {
          if (Math.abs(at) > reach + SLACK) continue;
          const tried = { ...asked, at: snap(at), width: w, depth: d };
          if (cost + off >= least || conflictOn(host, tried, others)) continue;
          const { extension } = roofed(host, tried);
          if (extension) [best, least] = [extension, cost + off];
        }
      }
    }
  }
  return { extension: best, conflict };
}

/** One measure of an extension moved towards `value` for as long as it can be built. The rest of it stays. */
export function pullExtension(host: Host, from: HouseExtension, change: (value: number) => HouseExtension, start: number, value: number, others: readonly HouseExtension[]): Fitted {
  const asked = change(value);
  let conflict = conflictOf(host, asked, others);
  if (!conflict) return { extension: asked, conflict: null };
  // From where it stands outwards: what is behind an obstacle cannot be reached by pulling.
  const way = Math.sign(value - start);
  let reached = from;
  for (let step = 1; step <= 400; step += 1) {
    const at = snap(start + way * step * RULES.snap);
    if (way === 0 || (way > 0 ? at > value : at < value)) break;
    const next = change(at);
    const met = conflictOf(host, next, others);
    if (met) {
      conflict = met;
      break;
    }
    reached = next;
  }
  return { extension: reached, conflict };
}

/** An extension of the usual size in the middle of a wall. */
export function plainExtension(host: Host, kind: ExtensionKind, side: HouseSide, id: string): HouseExtension {
  const rules = RULES.kinds[kind];
  const width = Math.min(rules.starts.width, snap(2 * host.reach(side) - 0.05));
  const depth = rules.starts.depth;
  const rise = Math.round((kind === 'wing' ? (rules.pitch * width) / 2 : rules.pitch * depth) * 10) / 10;
  return { id, kind, host: host.id, side, at: 0, width: Math.max(width, narrowest(host, kind)), depth, rise, storeys: 1, height: RULES.kinds['lean-to'].wall };
}
