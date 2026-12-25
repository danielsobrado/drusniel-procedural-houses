/** Decides where the houses of a village stand. Plain numbers in, plain numbers out. */

/** A design seen from above, in its own frame. Its front looks along +Z. */
export interface Footprint {
  readonly min: readonly [number, number];
  readonly max: readonly [number, number];
}

export interface Placement {
  readonly design: number;
  readonly x: number;
  readonly z: number;
  /** Radians about Y. */
  readonly yaw: number;
}

export interface Street {
  readonly points: readonly (readonly [number, number])[];
  readonly width: number;
}

export interface VillagePlan {
  readonly houses: readonly Placement[];
  readonly props: readonly Placement[];
  readonly streets: readonly Street[];
  readonly plaza: number;
  readonly radius: number;
}

export interface VillageOrder {
  readonly houses: readonly Footprint[];
  readonly centre: Footprint | undefined;
  readonly props: readonly Footprint[];
  readonly count: number;
  readonly spacing: number;
  /** 0 to 1. */
  readonly propShare: number;
  readonly seed: number;
}

type Corners = readonly (readonly [number, number])[];

const STREET_WIDTH = 5;
const GAP = 1.6;
const STEP = 0.75;
const LONGEST_STREET = 140;

export function seededRandom(seed: number): () => number {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The ground a placed footprint covers, `margin` wider on every side. */
export function cornersOf({ min, max }: Footprint, { x, z, yaw }: Placement, margin = 0): Corners {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return ([[min[0] - margin, min[1] - margin], [max[0] + margin, min[1] - margin], [max[0] + margin, max[1] + margin], [min[0] - margin, max[1] + margin]] as const)
    .map(([u, v]) => [x + u * cos + v * sin, z - u * sin + v * cos] as const);
}

/** Whether two convex outlines share ground. */
export function outlinesMeet(a: Corners, b: Corners): boolean {
  for (const outline of [a, b]) {
    for (let i = 0; i < outline.length; i += 1) {
      const [x0, z0] = outline[i] as readonly [number, number];
      const [x1, z1] = outline[(i + 1) % outline.length] as readonly [number, number];
      const nx = z1 - z0;
      const nz = x0 - x1;
      const reach = (corners: Corners): [number, number] => {
        const values = corners.map(([x, z]) => x * nx + z * nz);
        return [Math.min(...values), Math.max(...values)];
      };
      const [lowA, highA] = reach(a);
      const [lowB, highB] = reach(b);
      if (highA <= lowB || highB <= lowA) return false;
    }
  }
  return true;
}

/** How far a point is from a line of points. */
export function distanceToLine(points: Street['points'], x: number, z: number): number {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const [ax, az] = points[i - 1] as readonly [number, number];
    const [bx, bz] = points[i] as readonly [number, number];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return nearest;
}

/** A street from the plaza outward that bends a little. */
function layStreet(angle: number, from: number, bend: number): Street {
  const points: [number, number][] = [[Math.sin(angle) * from, Math.cos(angle) * from]];
  for (let length = 4; from + length <= LONGEST_STREET; length += 4) {
    const [x, z] = points[points.length - 1] as [number, number];
    const heading = angle + bend * length;
    points.push([x + Math.sin(heading) * 4, z + Math.cos(heading) * 4]);
  }
  return { points, width: STREET_WIDTH };
}

function along({ points }: Street, distance: number): { x: number; z: number; heading: number } | undefined {
  let left = distance;
  for (let i = 1; i < points.length; i += 1) {
    const [ax, az] = points[i - 1] as readonly [number, number];
    const [bx, bz] = points[i] as readonly [number, number];
    const length = Math.hypot(bx - ax, bz - az);
    if (left <= length) return { x: ax + ((bx - ax) * left) / length, z: az + ((bz - az) * left) / length, heading: Math.atan2(bx - ax, bz - az) };
    left -= length;
  }
  return undefined;
}

/** Houses line streets that leave a plaza, fronts to the street, and never stand in each other or on a street. */
export function planVillage(order: VillageOrder): VillagePlan {
  const random = seededRandom(order.seed);
  const { centre } = order;
  const plaza = Math.max(9, centre ? Math.hypot(...[0, 1].map((k) => Math.max(-(centre.min[k] as number), centre.max[k] as number))) + 5 : 0);
  const arms = order.count < 8 ? 2 : order.count < 22 ? 3 : 4;
  const turn = random() * Math.PI * 2;
  const streets = Array.from({ length: arms }, (_, arm) =>
    layStreet(turn + ((arm + (random() - 0.5) * 0.3) / arms) * Math.PI * 2, plaza - 1, (random() - 0.5) * 0.011));
  const houses: Placement[] = [];
  const taken: Corners[] = [];
  const free = (corners: Corners): boolean => {
    if (taken.some((other) => outlinesMeet(corners, other))) return false;
    // Walk the outline: a street or the plaza must not touch it.
    for (let i = 0; i < 4; i += 1) {
      const [ax, az] = corners[i] as readonly [number, number];
      const [bx, bz] = corners[(i + 1) % 4] as readonly [number, number];
      for (let t = 0; t < 1; t += 0.1) {
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        if (Math.hypot(x, z) < plaza) return false;
        if (streets.some(({ points, width }) => distanceToLine(points, x, z) < width / 2)) return false;
      }
    }
    return true;
  };
  const next = new Array<number>(arms * 2).fill(0);
  const bag: number[] = [];
  const draw = (): number => {
    if (bag.length === 0) for (let i = 0; i < order.houses.length; i += 1) bag.splice(Math.floor(random() * (bag.length + 1)), 0, i);
    return bag.pop() as number;
  };
  // The row that reaches least far takes the next house, so that the village grows evenly.
  while (houses.length < order.count && order.houses.length > 0) {
    const row = next.indexOf(Math.min(...next));
    const street = streets[row % arms] as Street;
    const side = row < arms ? 1 : -1;
    const design = draw();
    const footprint = order.houses[design] as Footprint;
    const half = (footprint.max[0] - footprint.min[0]) / 2;
    const middle = (footprint.max[0] + footprint.min[0]) / 2;
    const setback = STREET_WIDTH / 2 + 0.7 + random() * 1.4 * order.spacing;
    let placed = false;
    for (let at = (next[row] as number) + half; ; at += STEP) {
      const spot = along(street, at);
      if (!spot) break;
      const yaw = spot.heading - (side * Math.PI) / 2 + (random() - 0.5) * 0.08;
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      const back = setback + footprint.max[1];
      // The front looks along (sin, cos); the house stands behind it, its middle on the spot.
      const placement: Placement = { design, yaw, x: spot.x - sin * back - middle * cos, z: spot.z - cos * back + middle * sin };
      const corners = cornersOf(footprint, placement, (GAP * order.spacing) / 2);
      if (!free(corners)) continue;
      houses.push(placement);
      taken.push(corners);
      next[row] = at + half + GAP * order.spacing;
      placed = true;
      break;
    }
    if (!placed) {
      next[row] = Infinity;
      if (next.every((value) => value === Infinity)) break;
    }
  }
  const radius = houses.reduce((far, { x, z }) => Math.max(far, Math.hypot(x, z) + 10), plaza + 6);
  return { houses, props: placeProps(order, streets, taken, plaza, radius, random), streets: streets.map((street) => trim(street, radius)), plaza, radius };
}

function trim(street: Street, radius: number): Street {
  return { ...street, points: street.points.filter(([x, z], index) => index < 2 || Math.hypot(x, z) < radius + 6) };
}

/** Small things round the plaza and along the streets' edges. */
function placeProps(order: VillageOrder, streets: readonly Street[], houses: readonly Corners[], plaza: number, radius: number, random: () => number): Placement[] {
  const props: Placement[] = [];
  if (order.props.length === 0 || order.propShare <= 0) return props;
  const taken = [...houses];
  const add = (x: number, z: number, yaw: number): void => {
    const design = Math.floor(random() * order.props.length);
    const placement = { design, x, z, yaw };
    const corners = cornersOf(order.props[design] as Footprint, placement, 0.25);
    if (taken.some((other) => outlinesMeet(corners, other))) return;
    if (streets.some(({ points }) => corners.some(([cx, cz]) => distanceToLine(points, cx, cz) < STREET_WIDTH / 2 - 0.9))) return;
    taken.push(corners);
    props.push(placement);
  };
  const round = Math.round(8 * order.propShare);
  for (let i = 0; i < round; i += 1) {
    const angle = ((i + random() * 0.6) / round) * Math.PI * 2;
    add(Math.sin(angle) * (plaza - 1.6), Math.cos(angle) * (plaza - 1.6), angle + Math.PI);
  }
  for (const street of streets) {
    for (let at = 7; ; at += 9 / order.propShare) {
      const spot = along(street, at);
      if (!spot || Math.hypot(spot.x, spot.z) > radius) break;
      const side = random() < 0.5 ? 1 : -1;
      const off = (STREET_WIDTH / 2 + 0.25) * side;
      add(spot.x + Math.cos(spot.heading) * off, spot.z - Math.sin(spot.heading) * off, spot.heading - (side * Math.PI) / 2);
    }
  }
  return props;
}
