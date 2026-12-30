import { applyCutFeatures } from '../../kernel/construction/ConstructionCutFeatures.js';
import { cutFeatureStyle, resolveCutStroke } from '../../kernel/construction/ConstructionCutStroke.js';
import { normalizeWall, type Wall, type WallOpening, type WallOpeningKind, type WallOpeningProfile } from './Wall';
import { arcTableOf, nearestOnWall, wallHeightAt, type GroundPoint } from './wallCurve';

export interface OpeningLook {
  /** Left out, a line across a wall makes an arch and one that stops at it a door. */
  readonly kind?: WallOpeningKind;
  readonly profile?: WallOpeningProfile;
  readonly dressed?: boolean;
}

interface Cut {
  readonly constructionId: string;
  readonly segmentId: string;
  readonly arcFraction: number;
  readonly kind: 'arch' | 'door';
  readonly width: number;
  readonly height: number;
}

const WIDTHS: Readonly<Record<WallOpeningKind, number>> = { arch: 2.2, gate: 2.8, door: 1.3, window: 0.9 };
const HEADROOM = 0.3;
/** Minimum masonry pier between adjacent wall openings so dressed arch rings never intersect. */
const PIER_GAP = 0.55;
const END_MARGIN = 0.35;
const EPS = 1e-4;

function arcDistance(a: number, b: number, total: number, closed: boolean): number {
  const direct = Math.abs(a - b);
  return closed ? Math.min(direct, total - direct) : direct;
}

function wrapArc(s: number, total: number): number {
  return ((s % total) + total) % total;
}

function openingsOverlap(a: { readonly arc: number; readonly width: number }, b: { readonly arc: number; readonly width: number }, total: number, closed: boolean): boolean {
  return arcDistance(a.arc, b.arc, total, closed) < (a.width + b.width) / 2 + PIER_GAP - EPS;
}

/**
 * Pushes colliding wall openings smoothly aside along the wall curve (or drops lower-priority ones that
 * cannot physically fit) so dressed arch rings and jambs never overlap. Non-colliding walls stay untouched.
 */
function resolveWallOpenings(wall: Wall, openings: readonly WallOpening[], priorityIds: ReadonlySet<string> = new Set()): readonly WallOpening[] {
  if (openings.length < 2) return openings;
  const table = arcTableOf(wall);
  const total = table.totalLength;
  const closed = wall.path.closed;
  const items = openings.map((opening, index) => ({
    index,
    opening,
    arc: table.toArc(opening.segmentId, opening.arcFraction),
    width: opening.width
  }));

  let hasCollision = false;
  for (let i = 0; i < items.length && !hasCollision; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (openingsOverlap(items[i]!, items[j]!, total, closed)) {
        hasCollision = true;
        break;
      }
    }
  }
  if (!hasCollision) return openings;

  const ordered = [...items].sort((a, b) => {
    const pa = priorityIds.has(a.opening.id) ? 0 : 1;
    const pb = priorityIds.has(b.opening.id) ? 0 : 1;
    return pa !== pb ? pa - pb : a.index - b.index;
  });

  const placed: { readonly index: number; readonly opening: WallOpening; readonly arc: number; readonly width: number }[] = [];
  for (const item of ordered) {
    const minS = closed ? 0 : item.width / 2 + END_MARGIN;
    const maxS = closed ? total : total - item.width / 2 - END_MARGIN;
    if (!closed && minS > maxS + EPS) continue;
    const clampS = (s: number): number => (closed ? wrapArc(s, total) : Math.max(minS, Math.min(maxS, s)));
    const desired = clampS(item.arc);

    if (placed.every((p) => !openingsOverlap({ arc: desired, width: item.width }, p, total, closed))) {
      const spot = Math.abs(desired - item.arc) <= EPS ? null : table.fromArc(desired);
      placed.push({
        index: item.index,
        opening: spot ? { ...item.opening, ...spot } : item.opening,
        arc: desired,
        width: item.width
      });
      continue;
    }

    let bestArc: number | null = null;
    let bestDist = Infinity;
    for (const blocker of placed) {
      const sep = (blocker.width + item.width) / 2 + PIER_GAP;
      for (const raw of [blocker.arc - sep, blocker.arc + sep]) {
        if (!closed && (raw < minS - EPS || raw > maxS + EPS)) continue;
        const candidate = clampS(raw);
        if (placed.some((other) => openingsOverlap({ arc: candidate, width: item.width }, other, total, closed))) continue;
        const dist = arcDistance(candidate, item.arc, total, closed);
        if (dist < bestDist - EPS) {
          bestDist = dist;
          bestArc = candidate;
        }
      }
    }
    if (bestArc !== null) {
      const spot = table.fromArc(bestArc);
      placed.push({ index: item.index, opening: { ...item.opening, ...spot }, arc: bestArc, width: item.width });
    }
  }

  placed.sort((a, b) => a.index - b.index);
  return placed.map(({ opening }) => opening);
}

function carve(wall: Wall, cuts: readonly Cut[], look: OpeningLook): Wall {
  const { kind, profile = 'round', dressed = true } = look;
  const beforeIds = new Set(wall.features.map(({ id }) => id));
  const { record } = applyCutFeatures(wall, cuts, {
    arcTable: arcTableOf(wall),
    // The kernel lets a line's shape limit the kind. Here the kind that was asked for wins.
    styleFor: (cut: Cut) => cutFeatureStyle(kind ? { ...cut, kind: kind === 'arch' || kind === 'gate' ? 'arch' : 'door' } : cut, { kind: kind ?? null, profile, dressed } as object)
  } as object);
  const raw = record as unknown as Wall;
  const addedIds = new Set(raw.features.filter(({ id }) => !beforeIds.has(id)).map(({ id }) => id));
  const features = resolveWallOpenings(wall, raw.features, addedIds);
  return normalizeWall({ ...raw, features, path: { ...raw.path, features }, revision: wall.revision + 1 });
}

/** Carves every wall that a line drawn on the ground crosses or stops at. Walls it misses come back as they were. */
export function carveWalls(walls: readonly Wall[], stroke: readonly GroundPoint[], look: OpeningLook = {}): readonly Wall[] {
  if (stroke.length < 2) return walls;
  const cuts = resolveCutStroke(stroke as GroundPoint[], walls as Wall[], {
    arcTableFor: (id: string) => arcTableOf(walls.find((wall) => wall.id === id) as Wall),
    heightAt: (wall: Wall, along: number) => wallHeightAt(wall, along),
    ...(look.kind ? { archWidth: WIDTHS[look.kind], doorWidth: WIDTHS[look.kind] } : {})
  } as object) as unknown as Cut[];
  if (cuts.length === 0) return walls;
  return walls.map((wall) => {
    const own = cuts.filter(({ constructionId }) => constructionId === wall.id);
    return own.length === 0 ? wall : carve(wall, own, look);
  });
}

/** Puts one opening where somebody pointed at the wall. `y` is where a window's middle goes. */
export function openWall(wall: Wall, point: GroundPoint & { readonly y?: number }, look: OpeningLook & { readonly kind: WallOpeningKind }): Wall {
  const { spot, along } = nearestOnWall(wall, point);
  const crown = wallHeightAt(wall, along);
  const width = Math.min(WIDTHS[look.kind], Math.max(0.4, crown * 0.9));
  const height = Math.max(0.6, Math.min(crown - HEADROOM, crown * 0.78));
  const before = new Set(wall.features.map(({ id }) => id));
  const carved = carve(wall, [{ constructionId: wall.id, ...spot, kind: 'arch', width, height }], look);
  if (look.kind !== 'window' || point.y === undefined) return carved;
  const tall = Math.min(1.2, crown * 0.4);
  const sill = Math.max(0.25, Math.min(crown - HEADROOM - tall, point.y - tall / 2));
  return changeOpenings(carved, (openings) => openings.map((opening) => (before.has(opening.id) ? opening : { ...opening, height: tall, sill })));
}

export function changeOpenings(wall: Wall, change: (openings: readonly WallOpening[]) => readonly WallOpening[]): Wall {
  const raw = change(wall.features);
  const changedIds = new Set<string>();
  const beforeById = new Map(wall.features.map((o) => [o.id, o]));
  for (const o of raw) {
    const prev = beforeById.get(o.id);
    if (!prev || prev.segmentId !== o.segmentId || Math.abs(prev.arcFraction - o.arcFraction) > EPS || Math.abs(prev.width - o.width) > EPS) {
      changedIds.add(o.id);
    }
  }
  const features = resolveWallOpenings(wall, raw, changedIds);
  return normalizeWall({ ...wall, revision: wall.revision + 1, features, path: { ...wall.path, features } });
}
