/** Which stone every vertex of a part belongs to, and where the middle of each is. */
export interface PartStones {
  /** One entry a vertex. */
  readonly of: Uint16Array;
  /** Three numbers a stone. */
  readonly centres: Float32Array;
  /** Metres from its foot to its top. */
  readonly heights: Float32Array;
}

/** Corners nearer than this are one, metres. Joints are wider. */
const SAME = 1e-4;

/** Tells the stones of a merged part apart: what no triangle joins is another stone. Null when there are too many to number. */
export function findStones(positions: Float32Array, indices: ArrayLike<number>): PartStones | null {
  const count = positions.length / 3;
  const parent = new Uint32Array(count).map((_, vertex) => vertex);
  const root = (vertex: number): number => {
    let at = vertex;
    while (parent[at] !== at) at = parent[at] = parent[parent[at] as number] as number;
    return at;
  };
  // A stone's faces have corners of their own, so the place joins them.
  const places = new Map<string, number>();
  for (let vertex = 0; vertex < count; vertex += 1) {
    const key = `${Math.round((positions[vertex * 3] as number) / SAME)},${Math.round((positions[vertex * 3 + 1] as number) / SAME)},${Math.round((positions[vertex * 3 + 2] as number) / SAME)}`;
    const first = places.get(key);
    if (first === undefined) places.set(key, vertex);
    else parent[root(vertex)] = root(first);
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i] as number);
    parent[root(indices[i + 1] as number)] = a;
    parent[root(indices[i + 2] as number)] = a;
  }
  const numbers = new Map<number, number>();
  const of = new Uint16Array(count);
  const low: number[] = [];
  const high: number[] = [];
  for (let vertex = 0; vertex < count; vertex += 1) {
    const at = root(vertex);
    let stone = numbers.get(at);
    if (stone === undefined) {
      stone = numbers.size;
      if (stone > 65535) return null;
      numbers.set(at, stone);
      low.push(Infinity, Infinity, Infinity);
      high.push(-Infinity, -Infinity, -Infinity);
    }
    of[vertex] = stone;
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[vertex * 3 + axis] as number;
      low[stone * 3 + axis] = Math.min(low[stone * 3 + axis] as number, value);
      high[stone * 3 + axis] = Math.max(high[stone * 3 + axis] as number, value);
    }
  }
  return {
    of,
    centres: Float32Array.from(low, (value, i) => (value + (high[i] as number)) / 2),
    heights: Float32Array.from({ length: numbers.size }, (_, stone) => (high[stone * 3 + 1] as number) - (low[stone * 3 + 1] as number))
  };
}
