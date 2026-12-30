import type { HouseRecipe } from '../HouseRecipe';
import { clamp, normalizeHouseEdits, RULES, type HouseCut, type HouseEdits, type HouseEditsInput, type HouseExtension, type HouseOpeningEdit } from './edits';
import { settled, stretched } from './editHouse';
import { hostsOf, isAcross, outOfHost, shareOf, sideOf, wallLength, type Host, type Volume, type WallOpening } from './hosts';
import { overWall, topOf } from './rules';

/** Where an opening is on its wall, metres: its middle along the wall, its foot over the floor of its part, and its size. */
export interface OpeningPlace {
  readonly along: number;
  readonly foot: number;
  readonly width: number;
  readonly height: number;
}

type Triple = readonly [number, number, number];

/** A window or a door that can be moved by hand. */
export interface EditableOpening extends OpeningPlace {
  /** What its edit is kept under. */
  readonly key: string;
  readonly door: boolean;
  /** Its corners in the frame of the finished house, from the lower left one round. */
  readonly corners: readonly [Triple, Triple, Triple, Triple];
  /** The way its wall faces, and the way along it. */
  readonly out: Triple;
  readonly way: Triple;
}

const nameOf = (host: Pick<Host, 'id'>, opening: Pick<WallOpening, 'id'>): string => `${host.id}/${opening.id}`;

function shownOpening(host: Host, opening: WallOpening): EditableOpening {
  const { side, along, width, y0, y1, door } = opening;
  const towards = side === 'front' || side === 'right' ? 1 : -1;
  const face = towards * (wallLength(host, isAcross(side) ? 'right' : 'front') / 2 - host.setBack(side, along - width / 2, along + width / 2, y1));
  const at = (run: number, y: number, more = 0): Triple => {
    const [x, z] = outOfHost(host, isAcross(side) ? run : face + towards * more, isAcross(side) ? face + towards * more : run);
    return [x, y + host.floor, z];
  };
  const [middle, right, ahead] = [at(along, y0), at(along + 1, y0), at(along, y0, 1)];
  const less = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return {
    key: nameOf(host, opening), along, foot: y0, width, height: y1 - y0, door, out: less(ahead, middle), way: less(right, middle),
    corners: [at(along - width / 2, y0), at(along + width / 2, y0), at(along + width / 2, y1), at(along - width / 2, y1)]
  };
}

const beside = (extensions: readonly HouseExtension[], { id }: Host, { side }: WallOpening): readonly HouseExtension[] => extensions.filter((entry) => entry.host === id && entry.side === side);

/** Whether something was built before it. */
const behind = (extensions: readonly HouseExtension[], host: Host, opening: WallOpening): boolean =>
  beside(extensions, host, opening).some((entry) => Math.abs(entry.at - opening.along) < (entry.width + opening.width) / 2 && opening.y0 < topOf(host, entry) && opening.y1 > overWall(host, entry));

/** Every window and door of a house, given as it was designed together with its edits, that can be moved. */
export function editableOpenings(recipe: HouseRecipe, input: HouseEditsInput): readonly EditableOpening[] {
  const { cuts: _cuts, ...edits } = normalizeHouseEdits(input);
  const { hosts } = stretched(recipe, edits);
  const built = settled(hosts, edits.extensions);
  return hosts.filter(({ opens }) => opens).flatMap((host) => host.openings.filter((opening) => !behind(built, host, opening)).map((opening) => shownOpening(host, opening)));
}

const overlapsVertically = (aFoot: number, aTop: number, bFoot: number, bTop: number): boolean =>
  aFoot < bTop + RULES.window.gap / 2 && aTop > bFoot - RULES.window.gap / 2;

/** Immovable stretches of a wall (structural blocks and built extensions) where an opening cannot stand. */
function solids(host: Host, extensions: readonly HouseExtension[], own: WallOpening, foot: number, top: number): [number, number][] {
  const { gap } = RULES.window;
  const face = (isAcross(own.side) ? host.depth : host.width) / 2;
  const towards = own.side === 'front' || own.side === 'right' ? 1 : -1;
  const before = host.blocks.filter(({ way, y0, y1 }) => !way && y0 < top && y1 > foot).flatMap((block): [number, number][] => {
    const [near, far, from, to] = isAcross(own.side) ? [block.z0, block.z1, block.x0, block.x1] : [block.x0, block.x1, block.z0, block.z1];
    const [low, high] = [Math.min(towards * near, towards * far), Math.max(towards * near, towards * far)];
    // What stands before it where it was designed belongs to it: a carved crest, a rock.
    const itsOwn = Math.abs((from + to) / 2 - own.along) < (to - from + own.width) / 2;
    return high > face + 0.05 && low < face + 0.4 && !itsOwn ? [[from - 0.05, to + 0.05]] : [];
  });
  const built = beside(extensions, host, own).filter((entry) => foot < topOf(host, entry) + entry.rise && top > overWall(host, entry)).map(({ at, width }): [number, number] => [at - width / 2 - gap, at + width / 2 + gap]);
  return [...before, ...built];
}

interface MovableSibling {
  readonly opening: WallOpening;
  readonly key: string;
  readonly far: number;
  readonly solids: readonly (readonly [number, number])[];
}

/** Pushes colliding sibling openings aside along the same wall so `own` can stand at `target`, or returns `null` if they cannot fit. */
function pushSiblings(
  host: Host,
  extensions: readonly HouseExtension[],
  own: WallOpening,
  target: number,
  foot: number,
  top: number,
  width: number,
  half: number
): Map<string, { readonly opening: WallOpening; readonly along: number }> | null {
  const { gap } = RULES.window;
  const siblings: MovableSibling[] = host.openings
    .filter((other) => other !== own && other.side === own.side)
    .map((opening) => ({
      opening,
      key: nameOf(host, opening),
      far: half - opening.width / 2,
      solids: solids(host, extensions, opening, opening.y0, opening.y1)
        .map(([from, to]) => [from - opening.width / 2, to + opening.width / 2] as const)
    }));

  const collidesOwn = (s: MovableSibling, at: number): boolean =>
    overlapsVertically(foot, top, s.opening.y0, s.opening.y1) &&
    Math.abs(at - target) < (width + s.opening.width) / 2 + gap - 1e-6;

  const colliding = siblings.map((_, i) => i).filter((i) => collidesOwn(siblings[i]!, siblings[i]!.opening.along));
  if (colliding.length === 0) return new Map();

  const clearOfSolids = (at: number, s: MovableSibling): boolean =>
    Math.abs(at) <= s.far + 1e-6 && s.solids.every(([from, to]) => at <= from + 1e-6 || at >= to - 1e-6);

  const nudgeEdge = (edge: number, dir: 1 | -1, limit: number): number =>
    dir > 0 ? Math.min(Math.max(edge, limit), edge + 1e-3) : Math.max(Math.min(edge, -limit), edge - 1e-3);

  const advanceClear = (start: number, dir: 1 | -1, s: MovableSibling): number | null => {
    let pos = start;
    const avoidOwn = overlapsVertically(foot, top, s.opening.y0, s.opening.y1);
    const ownMin = target - (width + s.opening.width) / 2 - gap;
    const ownMax = target + (width + s.opening.width) / 2 + gap;
    for (let step = 0; step <= s.solids.length + 2; step += 1) {
      let moved = false;
      if (avoidOwn && pos > ownMin + 1e-6 && pos < ownMax - 1e-6) {
        pos = nudgeEdge(dir > 0 ? ownMax : ownMin, dir, s.far);
        moved = true;
      }
      for (const [from, to] of s.solids) {
        if (pos > from + 1e-6 && pos < to - 1e-6) {
          pos = nudgeEdge(dir > 0 ? to : from, dir, s.far);
          moved = true;
        }
      }
      if (!moved) break;
    }
    return clearOfSolids(pos, s) && (!avoidOwn || pos <= ownMin + 1e-6 || pos >= ownMax - 1e-6) ? pos : null;
  };

  const pushCascade = (positions: number[], idx: number, bound: number, dir: 1 | -1, visiting: Set<number>): boolean => {
    if (visiting.has(idx)) return false;
    const s = siblings[idx]!;
    const candidate = dir > 0 ? Math.max(positions[idx]!, bound) : Math.min(positions[idx]!, bound);
    const placed = advanceClear(candidate, dir, s);
    if (placed === null) return false;
    positions[idx] = placed;
    visiting.add(idx);
    const hit = siblings
      .map((other, j) => ({ other, j }))
      .filter(({ other, j }) =>
        j !== idx &&
        overlapsVertically(s.opening.y0, s.opening.y1, other.opening.y0, other.opening.y1) &&
        Math.abs(positions[j]! - placed) < (s.opening.width + other.opening.width) / 2 + gap - 1e-6
      )
      .sort((a, b) => dir * (positions[a.j]! - positions[b.j]!));
    for (const { other, j } of hit) {
      const sep = (s.opening.width + other.opening.width) / 2 + gap;
      if (Math.abs(positions[j]! - placed) < sep - 1e-6) {
        const nextBound = nudgeEdge(placed + dir * sep, dir, other.far);
        if (!pushCascade(positions, j, nextBound, dir, visiting)) {
          visiting.delete(idx);
          return false;
        }
      }
    }
    visiting.delete(idx);
    return true;
  };

  const isAllClear = (positions: readonly number[]): boolean => {
    for (let i = 0; i < siblings.length; i += 1) {
      const s = siblings[i]!;
      const pos = positions[i]!;
      if (collidesOwn(s, pos)) return false;
      const moved = Math.abs(pos - s.opening.along) > 1e-6;
      if (!moved) continue;
      if (!clearOfSolids(pos, s)) return false;
      for (let j = 0; j < siblings.length; j += 1) {
        if (j === i) continue;
        const other = siblings[j]!;
        if (overlapsVertically(s.opening.y0, s.opening.y1, other.opening.y0, other.opening.y1) &&
          Math.abs(pos - positions[j]!) < (s.opening.width + other.opening.width) / 2 + gap - 1e-6) {
          return false;
        }
      }
    }
    return true;
  };

  const prefDir = (s: MovableSibling): 1 | -1 => {
    if (Math.abs(s.opening.along - target) > 1e-4) return s.opening.along > target ? 1 : -1;
    return own.along <= target ? 1 : -1;
  };

  const solve = (step: number, positions: number[]): number[] | null => {
    if (step === colliding.length) return isAllClear(positions) ? positions : null;
    const idx = colliding[step]!;
    const s = siblings[idx]!;
    if (!collidesOwn(s, positions[idx]!)) return solve(step + 1, positions);
    const first = prefDir(s);
    const sep = (width + s.opening.width) / 2 + gap;
    for (const dir of [first, (-first) as 1 | -1]) {
      const next = [...positions];
      const bound = nudgeEdge(target + dir * sep, dir, s.far);
      if (pushCascade(next, idx, bound, dir, new Set())) {
        const solved = solve(step + 1, next);
        if (solved !== null) return solved;
      }
    }
    return null;
  };

  const solved = solve(0, siblings.map((s) => s.opening.along));
  if (solved === null) return null;
  const pushed = new Map<string, { readonly opening: WallOpening; readonly along: number }>();
  for (let i = 0; i < siblings.length; i += 1) {
    const s = siblings[i]!;
    const nextAlong = solved[i]!;
    if (Math.abs(nextAlong - s.opening.along) > 1e-6) pushed.set(s.key, { opening: s.opening, along: nextAlong });
  }
  return pushed;
}

/** Moves or resizes a window or a door: to where it was asked, pushing colliding siblings aside when possible, or stopping at the nearest free place. */
export function moveOpening(recipe: HouseRecipe, input: HouseEditsInput, key: string, asked: OpeningPlace): { readonly edits: HouseEdits; readonly place: OpeningPlace | null; readonly conflict: string | null } {
  const edits = normalizeHouseEdits(input);
  const { cuts: _cuts, ...standing } = edits;
  const { hosts } = stretched(recipe, standing);
  const host = hosts.find(({ id, opens }) => opens && key.startsWith(`${id}/`));
  const own = host?.openings.find((opening) => nameOf(host, opening) === key);
  if (!host || !own) return { edits, place: null, conflict: 'It cannot be moved.' };
  const { corner, gap, sill, width: widths, height: heights } = RULES.window;
  const DOOR_SNAP = 0.35;
  // It stays in its storey.
  const middle = (own.y0 + own.y1) / 2;
  const storey = Math.max(0, host.tops.findIndex((top) => middle < top));
  const [floor, ceiling] = [storey === 0 ? 0 : host.tops[storey - 1]!, host.tops[storey]!];
  const half = host.reach(own.side) + RULES.corner - corner;
  const prevEdit = edits.openings?.[key];
  const morphedDoor = own.door && Boolean(prevEdit && prevEdit.up < -0.2);
  const originalDoor = own.door && !morphedDoor;
  const width = originalDoor ? own.width : clamp(asked.width, [widths[0]!, Math.min(widths[1]!, half * 0.8)]);
  // The frames of village houses are never lower than this.
  const least = host.merges ? heights[0]! : Math.max(heights[0]!, 0.3 + width / 2);
  const toDoor = !originalDoor && storey === 0 && asked.foot <= floor + DOOR_SNAP;
  const headroom = storey < host.tops.length - 1 ? 0.38 : 0.25;
  const height = originalDoor
    ? own.y1 - own.y0
    : toDoor
      ? clamp(Math.max(asked.height, 1.9), [1.55, Math.max(1.55, ceiling - floor - 0.18)])
      : clamp(asked.height, [least, Math.max(least, Math.min(heights[1]!, ceiling - floor - sill - headroom))]);
  const foot = originalDoor ? own.y0 : toDoor ? floor : clamp(asked.foot, [floor + sill, Math.max(floor + sill, ceiling - headroom - height)]);
  const far = half - width / 2;
  const builtExtensions = settled(hosts, edits.extensions);
  const solidWalls = solids(host, builtExtensions, own, foot, foot + height).map(([from, to]) => [from - width / 2, to + width / 2] as const);
  const solidFree = (at: number): boolean => Math.abs(at) <= far + 1e-6 && solidWalls.every(([from, to]) => at <= from + 1e-6 || at >= to - 1e-6);
  const wanted = clamp(asked.along, [-far, far]);
  const [target] = [wanted, ...solidWalls.flat()].filter(solidFree).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  if (target === undefined) return { edits, place: null, conflict: 'There is no room for it on this wall.' };

  const pushed = pushSiblings(host, builtExtensions, own, target, foot, foot + height, width, half);
  let along: number | undefined;
  if (pushed !== null) {
    along = target;
  } else {
    const siblingWalls = host.openings
      .filter((other) => other !== own && other.side === own.side && overlapsVertically(foot, foot + height, other.y0, other.y1))
      .map(({ along: at, width: w }) => [at - w / 2 - gap - width / 2, at + w / 2 + gap + width / 2] as const);
    const walls = [...siblingWalls, ...solidWalls];
    const free = (at: number): boolean => Math.abs(at) <= far + 1e-6 && walls.every(([from, to]) => at <= from + 1e-6 || at >= to - 1e-6);
    [along] = [wanted, ...walls.flat()].filter(free).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  }
  if (along === undefined) return { edits, place: null, conflict: 'There is no room for it on this wall.' };

  const old = edits.openings?.[key] ?? { along: 0, up: 0, wide: 0, tall: 0 };
  const more = (before: number, now: number, was: number): number => Number((before + now - was).toFixed(3));
  const edit: HouseOpeningEdit = { along: more(old.along, along, own.along), up: more(old.up, foot, own.y0), wide: more(old.wide, width, own.width), tall: more(old.tall, height, own.y1 - own.y0) };
  const nextOpenings: Record<string, HouseOpeningEdit> = { ...edits.openings, [key]: edit };
  if (pushed !== null) {
    for (const [sibKey, { opening: sib, along: sibAlong }] of pushed) {
      const prev = edits.openings?.[sibKey] ?? { along: 0, up: 0, wide: 0, tall: 0 };
      nextOpenings[sibKey] = { ...prev, along: more(prev.along, sibAlong, sib.along) };
    }
  }
  return { edits: normalizeHouseEdits({ ...edits, openings: nextOpenings }), place: { along, foot, width, height }, conflict: Math.abs(along - wanted) > 0.01 ? 'Something is in the way.' : null };
}

type Opening = Volume['openings'][number];

function openedVolume(volume: Volume, openings: HouseEdits['openings'], cuts: readonly HouseCut[]): Volume {
  const [host] = hostsOf({ composition: { version: 1, primitives: [volume] } } as unknown as HouseRecipe).hosts;
  if (!host?.opens) return volume;
  const found = new Map(host.openings.map((opening) => [opening.id, opening]));
  const moved = volume.openings.map((opening): Opening => {
    const [edit, at] = [openings?.[nameOf(host, opening)], found.get(opening.id)];
    if (!edit || !at) return opening;
    const rawBottom = opening.bottom + edit.up;
    const becomesDoor = opening.role === 'window' && rawBottom <= 0.35;
    return {
      ...opening,
      ...(becomesDoor ? { role: 'door' as const } : {}),
      at: Number(shareOf(volume, at.side, at.along + edit.along).toFixed(5)),
      bottom: becomesDoor ? 0 : Math.max(0, rawBottom),
      width: opening.width + edit.wide,
      height: becomesDoor ? Math.max(opening.height + edit.tall, 1.9) : opening.height + edit.tall
    };
  });
  // Where a path goes in there is no window and no smaller door.
  const kept = cuts.length === 0 ? moved : moved.filter((opening) => {
    const at = found.get(opening.id);
    const along = (at?.along ?? 0) + (openings?.[nameOf(host, opening)]?.along ?? 0);
    return !at || !cuts.some((cut) => cut.side === at.side && opening.bottom < cut.height + 0.1 && Math.abs(cut.at - along) < (cut.width + opening.width) / 2 + 0.12);
  });
  const { profile } = (volume.openings.find(({ role }) => role === 'door') ?? { profile: 'arched' }) as unknown as { profile: string };
  const made = cuts.map(({ id, side, at, kind, width, height }) => ({ id, role: kind, profile: kind === 'arch' && profile === 'square' && volume.surface !== 'planks' ? 'arched' : profile, at: Number(shareOf(volume, side, at).toFixed(5)), bottom: 0, width, height } as Opening));
  // Nor does a buttress stand in the way of who comes in.
  const place = (feature: Volume['features'][number]): boolean => {
    const at = feature.kind === 'buttress' ? sideOf(volume, feature.at) : null;
    return !at || !cuts.some((cut) => cut.side === at.side && Math.abs(cut.at - at.along) < (cut.width + feature.width) / 2 + 0.1);
  };
  return { ...volume, openings: [...kept, ...made], ...(cuts.length > 0 ? { features: volume.features.filter(place) } : {}) };
}

/** The volumes of a free-form house with their windows moved and the doorways of paths cut. */
export function openedVolumes(volumes: readonly Volume[], { openings, cuts = [] }: HouseEdits): readonly Volume[] {
  if (!openings && cuts.length === 0) return volumes;
  const names = Object.keys(openings ?? {});
  return volumes.map((volume) => {
    const own = cuts.filter(({ host }) => host === volume.id);
    return volume.kind === 'curved-volume' && (own.length > 0 || names.some((name) => name.startsWith(`${volume.id}/`))) ? openedVolume(volume, openings, own) : volume;
  });
}
