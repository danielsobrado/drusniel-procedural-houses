import { createShapeRoofSurface } from '../../kernel/workshop/shapes/ShapeRoofSurface.js';
import { planRegisteredShape } from '../../kernel/workshop/shapes/ShapeRegistry.js';
import { withStretch } from './editHouse';
import { clamp, RULES, snap, type HouseEdits, type HouseStretch } from './edits';
import { canGrow, groundRefusal, isRound, rangeOf, regrounded, wallSurface, withoutBlind } from './groundEdits';
import { intoHost, outer, outOfHost, type Volume } from './hosts';
import type { EditablePart, PartGrip, PartMove, PartRing, PartTurn } from './parts';
import type { PartStop } from './stops';

type Triple = readonly [number, number, number];
type Pair = readonly [number, number];

/** Corners of a ring. A many-sided tower gets its edges from them too. */
const AROUND = 72;

/** All volumes as designed, all as they stand now, and the edits between the two. */
export interface Ground {
  readonly designed: readonly Volume[];
  readonly standing: readonly Volume[];
  readonly edits: HouseEdits;
}

const buildingsOf = (all: readonly Volume[]): Volume[] => all.filter(({ kind, elevation, posts }) => kind === 'curved-volume' && elevation <= 0.05 && !posts);

/** Why a volume cannot be changed to a stretch, or null when it can. */
function refuses({ designed }: Ground, id: string, stretch: HouseStretch): string | null {
  const volume = designed.find((entry) => entry.id === id)!;
  return groundRefusal(withoutBlind(regrounded(designed, volume, stretch), designed), id, designed);
}

/** Steps from where it stands towards what is asked for, as far as it may. */
function reach(steps: number, allowed: (share: number) => string | null): { share: number; conflict: string | null } {
  const conflict = allowed(1);
  if (!conflict) return { share: 1, conflict };
  let [free, met] = [0, 1];
  let reason = conflict;
  // Halving finds the last free step in a few tries: each of them looks at every door.
  while ((met - free) * steps > 1) {
    const middle = Math.round(((free + met) / 2) * steps) / steps;
    if (middle <= free || middle >= met) break;
    const against = allowed(middle);
    if (against) [met, reason] = [middle, against];
    else free = middle;
  }
  return { share: free, conflict: reason };
}

/** What a place on the ground meets: a corner, a wall or the middle of a straight building near it. */
function meeting(volume: Volume, others: readonly Volume[], to: Pair): (PartStop & { readonly at: Pair }) | null {
  const [cx, cz] = [volume.position[0] + to[0], volume.position[1] + to[1]];
  const own = Math.max(volume.footprint.width, volume.footprint.depth) / 2;
  const found = others.filter(({ footprint }) => footprint.family === 'rounded').flatMap((other) => {
    const frame = { at: other.position, turn: other.rotation };
    const at = intoHost(frame, cx, cz);
    const { width, depth } = outer(other);
    const half = [width / 2, depth / 2] as const;
    if (at.some((value, axis) => Math.abs(value) > half[axis as 0 | 1] + own + 0.5)) return [];
    const near = at.map((value, axis) => {
      const [best] = [-half[axis as 0 | 1], 0, half[axis as 0 | 1]].sort((a, b) => Math.abs(a - value) - Math.abs(b - value));
      return Math.abs(best! - value) <= RULES.joins ? best! : null;
    });
    if (near[0] === null && near[1] === null) return [];
    const [u, v] = near.map((value, axis) => value ?? at[axis]!) as [number, number];
    const walls = near.filter((value) => value !== null && value !== 0).length;
    const [x, z] = outOfHost(frame, u, v);
    const place = (a: number, b: number, y: number): Triple => { const [px, pz] = outOfHost(frame, a, b); return [px, y, pz]; };
    const line = walls === 2 ? [place(u, v, 0), place(u, v, other.height)] as const
      : near[0] !== null && (near[0] !== 0 || near[1] === null) ? [place(u, -half[1], 0.05), place(u, half[1], 0.05)] as const : [place(-half[0], v, 0.05), place(half[0], v, 0.05)] as const;
    const label = walls === 2 ? `on the corner of ${other.label}` : walls === 1 ? `on the wall of ${other.label}` : `in the middle of ${other.label}`;
    return [{ at: [Number((x - volume.position[0]).toFixed(3)), Number((z - volume.position[1]).toFixed(3))] as const, value: 0, label, line, walls, away: Math.hypot(x - cx, z - cz) }];
  });
  return found.sort((a, b) => b.walls - a.walls || a.away - b.away)[0] ?? null;
}

/** How a building is moved over the ground. */
export function moveOf(ground: Ground, id: string): PartMove | null {
  const { designed, standing, edits } = ground;
  if (buildingsOf(designed).length < 1) return null;
  const [volume, now] = [designed.find((entry) => entry.id === id)!, standing.find((entry) => entry.id === id)!];
  const stretch = edits.stretches[id] ?? {};
  const value: Pair = [stretch.x ?? 0, stretch.z ?? 0];
  const others = buildingsOf(standing).filter((entry) => entry.id !== id);
  const with2 = ([x, z]: Pair): HouseStretch => ({ ...stretch, x, z });
  return {
    at: [now.position[0], 0.04, now.position[1]], value,
    meets: (to) => meeting(volume, others, to),
    pull: (asked, joins) => {
      const inside = asked.map((entry) => clamp(entry, [-RULES.round.away, RULES.round.away])) as unknown as Pair;
      const joint = joins ? meeting(volume, others, inside) : null;
      const goal: Pair = joint?.at ?? [snap(inside[0]), snap(inside[1])];
      const go = (from: Pair, end: Pair): { reached: Pair; conflict: string | null } => {
        const along = (share: number): Pair => (share === 1 ? end : [Number((from[0] + (end[0] - from[0]) * share).toFixed(3)), Number((from[1] + (end[1] - from[1]) * share).toFixed(3))]);
        const { share, conflict } = reach(Math.max(1, Math.round(Math.hypot(end[0] - from[0], end[1] - from[1]) / RULES.snap)), (part) => refuses(ground, id, with2(along(part))));
        return { reached: along(share), conflict };
      };
      const direct = go(value, goal);
      // What stops it one way may leave it free to slide along.
      const slid = direct.conflict ? [go(direct.reached, [goal[0], direct.reached[1]]).reached, go(direct.reached, [direct.reached[0], goal[1]]).reached] : [];
      const { conflict } = direct;
      const [reached] = [direct.reached, ...slid].sort((a, b) => Math.hypot(a[0] - goal[0], a[1] - goal[1]) - Math.hypot(b[0] - goal[0], b[1] - goal[1])) as [Pair];
      return { edits: withStretch(edits, id, with2(reached)), value: reached, conflict, joint: conflict ? null : joint };
    }
  };
}

const wrapAngle = (degrees: number): number => {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : Math.abs(wrapped) < 1e-6 ? 0 : Number(wrapped.toFixed(3));
};

/** How a building is turned in place, in degrees (-180..180). */
export function turnOf(ground: Ground, id: string): PartTurn | null {
  const { designed, standing, edits } = ground;
  if (buildingsOf(designed).length < 1) return null;
  const now = standing.find((entry) => entry.id === id);
  if (!now) return null;
  const stretch = edits.stretches[id] ?? {};
  const value = stretch.turn ?? 0;
  const { width, depth } = outer(now);
  const radius = Math.max(width, depth) / 2 + 0.85;
  const angle = (now.rotation * Math.PI) / 180;
  const [cx, cz] = now.position;
  const at: Triple = [Number((cx + Math.sin(angle) * radius).toFixed(3)), 0.06, Number((cz + Math.cos(angle) * radius).toFixed(3))];
  const centre: Triple = [cx, 0.06, cz];
  const withTurn = (turn: number): HouseStretch => ({ ...stretch, turn });
  return {
    at, centre, value,
    pull: (asked, joins) => {
      const step = joins ? 15 : 5;
      const goal = wrapAngle(Math.round(asked / step) * step);
      const delta = wrapAngle(goal - value);
      const steps = Math.max(1, Math.round(Math.abs(delta) / 5));
      const { share, conflict } = reach(steps, (part) => refuses(ground, id, withTurn(wrapAngle(value + delta * part))));
      const reached = share === 1 ? goal : wrapAngle(value + delta * share);
      return { edits: withStretch(edits, id, withTurn(reached)), value: reached, conflict };
    }
  };
}

/** Rings round a tower: at its foot, under its eaves and half way up its roof. */
function ringsOf(volume: Volume): PartRing[] {
  const surface = wallSurface(volume);
  const roof = createShapeRoofSurface(planRegisteredShape(volume as never) as never) as unknown as { heightAt(x: number, z: number): number };
  const [cx, cz] = volume.position;
  const around = (y: number): Triple[] => Array.from({ length: AROUND }, (_, index) => surface.point((surface.length * index) / AROUND, y, volume.thickness / 2 + 0.03));
  const eaves = around(volume.height);
  const level = (points: readonly Triple[], y: number): Triple[] => points.map(([x, , z]) => [x, y, z] as const);
  return [
    { kind: 'foot', points: level(around(0), 0.04) },
    { kind: 'eaves', points: level(eaves, volume.elevation + volume.height) },
    ...(volume.roof.family === 'flat' ? [] : [{ kind: 'roof' as const, points: eaves.map(([x, , z]) => { const [u, v] = [cx + (x - cx) / 2, cz + (z - cz) / 2]; return [u, roof.heightAt(u, v) + 0.06, v] as const; }) }])
  ];
}

/** A round or many-sided tower, taken hold of by its rings. */
export function roundPart(ground: Ground, id: string, raise: string): EditablePart {
  const { designed, standing, edits } = ground;
  const [volume, now] = [designed.find((entry) => entry.id === id)!, standing.find((entry) => entry.id === id)!];
  const stretch = edits.stretches[id] ?? {};
  const range = rangeOf(volume);
  const [x, z] = now.position;
  const rings = ringsOf(now);
  const wide = Math.max(...rings[1]!.points.map(([px, , pz]) => Math.hypot(px - x, pz - z)));
  const top = now.elevation + now.height;
  const grip = (measure: PartGrip['measure'], way: 'wide' | 'tall' | 'rise', label: string, value: number, limits: readonly number[], at: Triple, axis: Triple, rate: number): PartGrip => ({
    measure, label, value: Number(value.toFixed(3)), limits: limits as unknown as Pair, at, axis, rate, stops: way === 'wide' ? [] : level(standing, now, way),
    pull: (asked) => {
      const goal = clamp(asked, limits);
      const change = (size: number): HouseStretch => ({ ...stretch, [way]: Number(((stretch[way] ?? 0) + size - value).toFixed(3)) });
      const between = (share: number): number => Number((value + (goal - value) * share).toFixed(3));
      const { share, conflict } = reach(Math.max(1, Math.round(Math.abs(goal - value) / RULES.snap)), (part) => refuses(ground, id, change(between(part))));
      const reached = between(share);
      return { edits: withStretch(edits, id, change(reached)), value: reached, conflict };
    }
  });
  return {
    id, label: volume.label, kind: 'house', posts: false, raise, outline: rings[0]!.points, frame: [], rings, move: moveOf(ground, id), turn: turnOf(ground, id),
    grips: [
      // Out of the middle on both sides: the wall goes half as far as the width grows.
      grip('width', 'wide', 'Width', now.footprint.width, range.wide, [x + wide, top, z], [1, 0, 0], 0.5),
      ...(canGrow(now) ? [grip('height', 'tall', 'Walls', now.height, range.tall, [x, top, z + wide], [0, 1, 0], 1)] : []),
      ...(now.roof.family === 'flat' ? [] : [grip('ridge', 'rise', 'Roof', now.roof.rise, range.rise, [x, top + now.roof.rise, z], [0, 1, 0], 1)])
    ]
  };
}

/** Heights of other buildings that a tower can be level with. */
function level(standing: readonly Volume[], now: Volume, way: 'tall' | 'rise'): PartStop[] {
  const [low, high] = way === 'tall' ? RULES.round.height : RULES.round.ridge;
  const base = way === 'tall' ? now.elevation : now.elevation + now.height;
  return buildingsOf(standing).filter((other) => other.id !== now.id).flatMap((other) => {
    const eaves = other.elevation + other.height;
    const heights = way === 'tall' ? [[eaves, `level with the walls of ${other.label}`]] as const : other.roof.family === 'flat' ? [] : [[eaves + other.roof.rise, `as high as ${other.label}`]] as const;
    return heights.map(([y, label]): PartStop => ({ value: Number((y - base).toFixed(3)), label, line: [[now.position[0], y, now.position[1]], [other.position[0], y, other.position[1]]] }));
  }).filter(({ value }) => value > low! && value < high!);
}

export { isRound };
