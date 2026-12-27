/** The most wall between two windows that share a frame, metres, and the least that still is a mullion. */
const APART = 0.66;
const LEAST = 0.05;
const ALIKE = 0.03;
/** Windows in one frame. */
const MOST = 4;

const alike = (a, b) => (a.profile ?? 'arched') === (b.profile ?? 'arched') && Math.abs(a.bottom - b.bottom) < ALIKE && Math.abs(a.height - b.height) < ALIKE;

/** A wall bends between two windows on either side of a corner, and a frame does not. */
function straight(surface, from, to, y) {
  const way = (u) => { const [a, b] = [surface.point(u - 0.01, y), surface.point(u + 0.01, y)], long = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / long, (b[2] - a[2]) / long]; };
  const first = way(from);
  return [0.25, 0.5, 0.75, 1].every((t) => { const next = way(from + (to - from) * t); return first[0] * next[0] + first[1] * next[1] > 0.998; });
}

/**
 * Windows of one wall that stand close enough to share a surround: runs of two and more, each from left to right as the wall
 * runs. The windows stay what they were. `pair:<volume>:<window>:<window>` in `suppressed` keeps two apart.
 */
export function windowGroups(plan, surface) {
  const { suppressed = [] } = plan.primitive, length = surface.length, openings = plan.openings ?? plan.primitive.openings ?? [];
  if (openings.length < 2) return [];
  const windows = openings.filter(({ role, width }) => role === 'window' && width >= 0.3).map((opening) => ({ opening, u: opening.at * length })).sort((a, b) => a.u - b.u || a.opening.id.localeCompare(b.opening.id));
  const next = (entry) => {
    const { opening, u } = entry;
    let best = null;
    for (const other of windows) {
      if (other === entry || !alike(opening, other.opening)) continue;
      const at = other.u < u && surface.closed ? other.u + length : other.u, gap = at - u - (opening.width + other.opening.width) / 2;
      if (gap < LEAST || gap > APART || (best && best.gap <= gap)) continue;
      best = { gap, entry: other, at };
    }
    if (!best) return null;
    const from = u + opening.width / 2, to = from + best.gap, y = opening.bottom + opening.height / 2;
    const between = openings.some((other) => other !== opening && other !== best.entry.opening && other.bottom < opening.bottom + opening.height && other.bottom + other.height > opening.bottom
      && [0, length].some((round) => other.at * length + round + other.width / 2 > from && other.at * length + round - other.width / 2 < to));
    if (between || surface.neighborExcluded((from + to) / 2, y) || !straight(surface, u, best.at, y)) return null;
    const names = [opening.id, best.entry.opening.id];
    return suppressed.includes(`pair:${plan.id}:${names.join(':')}`) || suppressed.includes(`pair:${plan.id}:${names.toReversed().join(':')}`) ? null : best;
  };
  const after = new Map(windows.map((entry) => [entry, next(entry)])), followed = new Set([...after.values()].filter(Boolean).map(({ entry }) => entry)), groups = [];
  for (const first of windows) {
    if (followed.has(first)) continue;
    const run = [{ opening: first.opening, u: first.u }];
    for (let link = after.get(first), turn = 0; link && run.length < MOST; link = after.get(link.entry)) {
      turn = link.at - link.entry.u + turn;
      run.push({ opening: link.entry.opening, u: link.entry.u + turn });
    }
    if (run.length > 1) groups.push(run);
  }
  return groups;
}

/** For each window in a frame, whether it has a neighbour before and after it. */
export function sharedSides(groups) {
  return new Map(groups.flatMap((run) => run.map(({ opening }, index) => [opening.id, { before: index > 0, after: index < run.length - 1 }])));
}
