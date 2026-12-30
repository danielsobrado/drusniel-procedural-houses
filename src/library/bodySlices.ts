/** Heights over the feet at which a body meets a wall. Anything lower is stepped on. */
const BODY = [0.5, 1, 1.45] as const;
/** Metres between the heights that slices are made for. */
const LAYER = 0.1;
/** Slices kept at once: a flight of stairs goes through some twenty, a crag one can climb about through eighty. */
const MOST = 128;
const CELL = 0.5;

/** The outlines of what stands in a body's way at one height, sorted into the cells they touch. */
interface Slice {
  /** Two points each. */
  readonly lines: Float32Array;
  readonly first: Uint32Array;
  readonly list: Uint32Array;
}

export interface BodySlices {
  keepOut(x: number, z: number, foot: number, radius: number): [number, number];
}

interface Extent {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** Where three heights cut the triangles, as lines in plan. */
function cut(points: Float32Array, foot: number): Float32Array {
  const lines: number[] = [];
  const p = (index: number): number => points[index] as number;
  for (let t = 0; t < points.length; t += 9) {
    const [ya, yb, yc] = [p(t + 1) - foot, p(t + 4) - foot, p(t + 7) - foot];
    if (Math.max(ya, yb, yc) < BODY[0] || Math.min(ya, yb, yc) > BODY[2]) continue;
    for (const height of BODY) {
      const [a, b, d] = [ya >= height, yb >= height, yc >= height];
      if (a === b && b === d) continue;
      // The corner that is alone on its side of the cut, and the two others.
      const lone = a === b ? 6 : a === d ? 3 : 0;
      const [m, n] = [(lone + 3) % 9, (lone + 6) % 9];
      const [lx, ly, lz] = [p(t + lone), p(t + lone + 1) - foot, p(t + lone + 2)];
      const s = (height - ly) / (p(t + m + 1) - foot - ly);
      const w = (height - ly) / (p(t + n + 1) - foot - ly);
      const [ax, az, bx, bz] = [lx + (p(t + m) - lx) * s, lz + (p(t + m + 2) - lz) * s, lx + (p(t + n) - lx) * w, lz + (p(t + n + 2) - lz) * w];
      // Crumbs a hair long lie between others that are not.
      if (Math.abs(ax - bx) + Math.abs(az - bz) > 0.004) lines.push(ax, az, bx, bz);
    }
  }
  return new Float32Array(lines);
}

/** Sorts each entry into the cells that its box covers: `first` says where a cell's part of `list` begins. */
export function sortIntoCells(count: number, cells: number, eachCell: (entry: number, visit: (cell: number) => void) => void): { first: Uint32Array; list: Uint32Array } {
  const first = new Uint32Array(cells + 1);
  for (let entry = 0; entry < count; entry += 1) eachCell(entry, (cell) => { first[cell + 1] = (first[cell + 1] as number) + 1; });
  for (let cell = 0; cell < cells; cell += 1) first[cell + 1] = (first[cell + 1] as number) + (first[cell] as number);
  const filled = first.slice();
  const list = new Uint32Array(first[cells] as number);
  for (let entry = 0; entry < count; entry += 1) {
    eachCell(entry, (cell) => {
      list[filled[cell] as number] = entry;
      filled[cell] = (filled[cell] as number) + 1;
    });
  }
  return { first, list };
}

/**
 * Keeps a round body out of walls. The walls are cut through once for each height somebody stands at, so that a step
 * compares it with a few lines and no triangle at all.
 */
export function createBodySlices(points: Float32Array, { x0, z0, x1, z1 }: Extent): BodySlices {
  const columns = Math.max(1, Math.ceil((x1 - x0) / CELL));
  const rows = Math.max(1, Math.ceil((z1 - z0) / CELL));
  const column = (x: number): number => Math.min(columns - 1, Math.max(0, Math.floor((x - x0) / CELL)));
  const row = (z: number): number => Math.min(rows - 1, Math.max(0, Math.floor((z - z0) / CELL)));
  const slices = new Map<number, Slice>();

  function sliceAt(foot: number): Slice {
    const layer = Math.round(foot / LAYER);
    let slice = slices.get(layer);
    if (slice) return slice;
    const lines = cut(points, layer * LAYER);
    const at = (index: number): number => lines[index] as number;
    slice = {
      lines, ...sortIntoCells(lines.length / 4, columns * rows, (line, visit) => {
        const l = line * 4;
        const [c0, c1] = [column(Math.min(at(l), at(l + 2))), column(Math.max(at(l), at(l + 2)))];
        const [r0, r1] = [row(Math.min(at(l + 1), at(l + 3))), row(Math.max(at(l + 1), at(l + 3)))];
        for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) visit(r * columns + c);
      })
    };
    if (slices.size >= MOST) slices.delete(slices.keys().next().value as number);
    slices.set(layer, slice);
    return slice;
  }

  return {
    keepOut(x, z, foot, radius) {
      let px = x;
      let pz = z;
      if (px < x0 - radius || pz < z0 - radius || px > x1 + radius || pz > z1 + radius) return [px, pz];
      const { lines, first, list } = sliceAt(foot);
      for (let pass = 0; pass < 3; pass += 1) {
        let moved = false;
        const c0 = column(px - radius), c1 = column(px + radius), r0 = row(pz - radius), r1 = row(pz + radius);
        for (let r = r0; r <= r1; r += 1) {
          for (let c = c0; c <= c1; c += 1) {
            const cell = r * columns + c;
            for (let i = first[cell] as number, end = first[cell + 1] as number; i < end; i += 1) {
              const l = (list[i] as number) * 4;
              const sx = lines[l] as number, sz = lines[l + 1] as number;
              const ex = (lines[l + 2] as number) - sx, ez = (lines[l + 3] as number) - sz;
              const k = Math.min(1, Math.max(0, ((px - sx) * ex + (pz - sz) * ez) / (ex * ex + ez * ez)));
              const ox = px - sx - ex * k, oz = pz - sz - ez * k;
              const near = ox * ox + oz * oz;
              if (near >= radius * radius || near < 1e-12) continue;
              const distance = Math.sqrt(near);
              px += (ox / distance) * (radius - distance);
              pz += (oz / distance) * (radius - distance);
              moved = true;
            }
          }
        }
        if (!moved) break;
      }
      return [px, pz];
    }
  };
}
