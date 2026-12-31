import { openingShape } from './OpeningShape.js';
import { boxFacades } from './HouseFacade.js';
import { SIDES, storeyHostId } from './HouseStoreys.js';

/** Which way along a wall its openings are counted, against the way a place on it is told: to the right for front and back, to the front for left and right. */
export const TURNED = Object.freeze({ front: 1, left: 1, back: -1, right: -1 });
/** Wall kept to the end of a facade, and over a rectangular opening. */
const CORNER = 0.12;
/** Extra headroom above an arched stone window so its voussoir ring never clips into an upper jetty beam. */
const ARCH_HEADROOM = 0.38;
/** Minimum horizontal clear wall between two vertically overlapping openings on the same facade, metres. */
const GAP = 0.26;
/** Vertical padding used when deciding whether two openings on the same facade share a horizontal band, metres. */
const V_PAD = 0.14;
const EPS = 1e-6;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const topOf = (opening) => opening.bottom + opening.springHeight + opening.radius;
const headroomOf = (opening, hasUpperStorey) => (!opening.door && !opening.rectangular && opening.radius > 0.05 && hasUpperStorey ? ARCH_HEADROOM : CORNER);
const overlapsVertically = (a, b) => a.bottom < topOf(b) + V_PAD && b.bottom < topOf(a) + V_PAD;
const overlapsHorizontally = (aX, aW, bX, bW) => Math.abs(aX - bX) < (aW + bW) / 2 + GAP - EPS;
const overlapsPair = (a, b) => overlapsVertically(a, b) && overlapsHorizontally(a.centerX, a.width, b.centerX, b.width);

/** Lowers what stands too high under a beam. A door stays on its floor, however low the storey: raised, it would leave a sill to climb over. */
function clampOpeningHeadroom(opening, wall) {
  if (opening.door) return opening;
  const headroom = headroomOf(opening, wall.hasUpper);
  const height = opening.springHeight + opening.radius;
  const maxTop = wall.height - headroom;
  if (opening.bottom + height <= maxTop + EPS) return opening;
  const bottom = Math.max(0.38, maxTop - height);
  const clampedHeight = Math.max(0.45, Math.min(height, maxTop - bottom));
  return Object.freeze({
    ...opening,
    ...openingShape({
      centerX: opening.centerX,
      bottom,
      width: opening.width,
      height: clampedHeight,
      arch: !opening.rectangular,
      door: opening.door,
    }),
  });
}

function moveOpeningTo(opening, centerX) {
  if (Math.abs(centerX - opening.centerX) <= EPS) return opening;
  return Object.freeze({
    ...opening,
    ...openingShape({
      centerX,
      bottom: opening.bottom,
      width: opening.width,
      height: opening.springHeight + opening.radius,
      arch: !opening.rectangular,
      door: opening.door,
    }),
  });
}

function resolveSingleWall(wall, entries, priorityKeys) {
  let hasCollision = false;
  for (let i = 0; i < entries.length && !hasCollision; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (overlapsPair(entries[i].opening, entries[j].opening)) {
        hasCollision = true;
        break;
      }
    }
  }
  if (!hasCollision) return { changed: false, entries };

  const ordered = [...entries].sort((a, b) => {
    const pA = priorityKeys.has(a.opening.key) || a.opening.placed ? 0 : 1;
    const pB = priorityKeys.has(b.opening.key) || b.opening.placed ? 0 : 1;
    if (pA !== pB) return pA - pB;
    const dA = a.opening.door ? 0 : 1;
    const dB = b.opening.door ? 0 : 1;
    if (dA !== dB) return dA - dB;
    return a.index - b.index;
  });

  const placed = [];
  for (const entry of ordered) {
    const o = entry.opening;
    const reach = Math.max(0, wall.length / 2 - o.width / 2 - CORNER);
    const blockers = placed.filter((p) => overlapsVertically(o, p.opening));
    const desired = clamp(o.centerX, -reach, reach);

    if (blockers.every((p) => !overlapsHorizontally(desired, o.width, p.opening.centerX, p.opening.width))) {
      placed.push({ index: entry.index, opening: moveOpeningTo(o, desired) });
      continue;
    }

    let bestX = null;
    let bestDist = Infinity;
    for (const p of blockers) {
      const step = (p.opening.width + o.width) / 2 + GAP;
      for (const candidate of [p.opening.centerX - step, p.opening.centerX + step]) {
        if (candidate < -reach - EPS || candidate > reach + EPS) continue;
        const x = clamp(candidate, -reach, reach);
        if (blockers.some((other) => overlapsHorizontally(x, o.width, other.opening.centerX, other.opening.width))) continue;
        const dist = Math.abs(x - o.centerX);
        if (dist < bestDist - EPS) {
          bestDist = dist;
          bestX = x;
        }
      }
    }

    if (bestX !== null) placed.push({ index: entry.index, opening: moveOpeningTo(o, bestX) });
  }

  return { changed: true, entries: placed };
}

/**
 * Deterministically pushes overlapping openings on the same facade apart (dropping lower-priority ones that cannot
 * fit). Walls with no pairwise overlap are returned completely unchanged.
 */
export function resolveWallOpenings(storeys, openings, priorityKeys = new Set()) {
  if (openings.length === 0) return openings;
  const maxY1 = Math.max(...storeys.map((s) => s.box.y1));
  const walls = new Map();
  for (const storey of storeys) {
    const facades = boxFacades(storey.box);
    const height = storey.box.y1 - storey.box.y0;
    const hasUpper = storey.box.y1 < maxY1 - 0.2;
    for (const side of SIDES) walls.set(storeyHostId(storey, side), { length: facades[side].length, height, hasUpper });
  }

  let anyChanged = false;
  const byHost = new Map();
  for (let index = 0; index < openings.length; index++) {
    const raw = openings[index];
    const wall = walls.get(raw.hostId);
    const opening = wall ? clampOpeningHeadroom(raw, wall) : raw;
    if (opening !== raw) anyChanged = true;
    let list = byHost.get(opening.hostId);
    if (!list) {
      list = [];
      byHost.set(opening.hostId, list);
    }
    list.push({ index, opening });
  }

  const kept = [];
  for (const [hostId, entries] of byHost) {
    const wall = walls.get(hostId);
    if (!wall || entries.length < 2) {
      kept.push(...entries);
      continue;
    }
    const resolved = resolveSingleWall(wall, entries, priorityKeys);
    if (resolved.changed) anyChanged = true;
    kept.push(...resolved.entries);
  }

  if (!anyChanged) return openings;
  kept.sort((a, b) => a.index - b.index);
  return kept.map((entry) => entry.opening);
}

/** Openings of a village design after somebody moved them by hand, with the doorways that paths cut. The names of all others stay. */
export function editOpenings(storeys, openings, edits) {
  const moved = new Map(Object.entries(edits?.openings ?? {}).map(([name, edit]) => [name.slice(name.indexOf('/') + 1), edit]));
  const cuts = edits?.cuts ?? [];
  if (moved.size === 0 && cuts.length === 0) return resolveWallOpenings(storeys, openings);
  const maxY1 = Math.max(...storeys.map((s) => s.box.y1));
  const walls = new Map(storeys.flatMap((storey) => {
    const facades = boxFacades(storey.box);
    const hasUpper = storey.box.y1 < maxY1 - 0.2;
    return SIDES.filter((side) => !(storey.skip ?? []).includes(side)).map((side) => [storeyHostId(storey, side), { side, storey, length: facades[side].length, height: storey.box.y1 - storey.box.y0, hasUpper }]);
  }));
  const placed = openings.map((opening) => {
    const edit = moved.get(opening.key), wall = walls.get(opening.hostId);
    if (!edit || !wall) return opening;
    const width = clamp(opening.width + edit.wide, 0.3, wall.length * 0.42);
    const rawBottom = opening.bottom + edit.up;
    const becomesDoor = !opening.door && wall.storey.box.y0 <= 0.1 && rawBottom <= 0.35;
    const isDoor = opening.door || becomesDoor;
    const headroom = headroomOf({ ...opening, door: isDoor }, wall.hasUpper);
    const rawHeight = opening.springHeight + opening.radius + edit.tall;
    const height = becomesDoor
      ? clamp(Math.max(rawHeight, 1.9), 1.55, wall.height - 0.18)
      : clamp(rawHeight, 0.35, Math.max(0.45, wall.height - headroom - 0.2));
    const bottom = isDoor ? 0 : clamp(rawBottom, 0, Math.max(0, wall.height - height - headroom));
    const reach = Math.max(0, wall.length / 2 - width / 2 - CORNER);
    return Object.freeze({
      ...opening, placed: true, door: isDoor,
      ...openingShape({ centerX: clamp(opening.centerX + edit.along * TURNED[wall.side], -reach, reach), bottom, width, height, arch: !opening.rectangular, door: isDoor }),
    });
  });
  const made = cuts.flatMap((cut) => {
    const storey = storeys.find(({ id }) => id === cut.host);
    if (!storey || (storey.skip ?? []).includes(cut.side)) return [];
    const passage = cut.kind === 'arch';
    return [Object.freeze({
      ...openingShape({ centerX: cut.at * TURNED[cut.side], bottom: 0, width: cut.width, height: cut.height, arch: passage, door: !passage }),
      componentId: cut.id, componentLabel: passage ? 'Archway' : 'Door to the path', key: cut.id, hostId: storeyHostId(storey, cut.side), placed: true, ...(passage ? { passage: true } : {}),
    })];
  });
  // Where a path goes in there is no window and no smaller door.
  const free = placed.filter((opening) => !made.some((cut) => cut.hostId === opening.hostId && opening.bottom < cut.springHeight + cut.radius + 0.1
    && Math.abs(cut.centerX - opening.centerX) < (cut.width + opening.width) / 2 + 0.12));
  const priorityKeys = new Set([...moved.keys(), ...made.map((cut) => cut.key)]);
  return resolveWallOpenings(storeys, [...free, ...made], priorityKeys);
}
