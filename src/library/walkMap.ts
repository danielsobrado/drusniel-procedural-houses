import { createBodySlices, sortIntoCells } from './bodySlices';
import type { HouseMesh } from './HouseMesh';
import { withHouseWays } from './interior/houseWays';
import { SOLID } from './solidSlots';
import { HOUSE_STEP } from './walkStep';

export { HOUSE_STEP };

/** Metres across one cell of the map. */
const CELL = 0.5;
/** Flatter than this, a face carries feet. */
const FLOOR_SLOPE = 0.5;

/** Where a body can go in and around one house: its walls, floors, steps and stairs. House frame, metres. */
export interface HouseWalkMap {
  /** The highest surface at or below `top`, or null where there is none: then it is the ground. */
  floorUnder(x: number, z: number, top: number): number | null;
  /** The lowest surface at or above `bottom`, or null under open sky. */
  ceilingOver(x: number, z: number, bottom: number): number | null;
  /** Moves a round body that stands at height `foot` out of the walls. */
  keepOut(x: number, z: number, foot: number, radius: number): [number, number];
  /** Whether anything of the house stands between a point and the open, in a direction. */
  blocks(x: number, y: number, z: number, dx: number, dy: number, dz: number): boolean;
  readonly bytes: number;
}

/** Nine numbers for each triangle of what is solid. */
function solidTriangles(mesh: Pick<HouseMesh, 'parts'>): Float32Array {
  const solid = mesh.parts.filter(({ slot }) => SOLID.has(slot));
  const points = new Float32Array(solid.reduce((sum, { indices }) => sum + indices.length * 3, 0));
  let at = 0;
  for (const { positions, indices } of solid) {
    for (let i = 0; i < indices.length; i += 1, at += 3) {
      const vertex = (indices[i] as number) * 3;
      points[at] = positions[vertex] as number;
      points[at + 1] = positions[vertex + 1] as number;
      points[at + 2] = positions[vertex + 2] as number;
    }
  }
  return points;
}

/** The triangles that carry feet, and how each rises: `y = a + b x + c z`. */
function flatTriangles(points: Float32Array): { readonly triangles: Uint32Array; readonly planes: Float32Array } {
  const triangles: number[] = [];
  const planes: number[] = [];
  for (let t = 0; t < points.length; t += 9) {
    const ax = points[t] as number, ay = points[t + 1] as number, az = points[t + 2] as number;
    const bx = (points[t + 3] as number) - ax, by = (points[t + 4] as number) - ay, bz = (points[t + 5] as number) - az;
    const cx = (points[t + 6] as number) - ax, cy = (points[t + 7] as number) - ay, cz = (points[t + 8] as number) - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    if (Math.abs(ny) < 1e-9 || Math.abs(ny) < FLOOR_SLOPE * Math.hypot(nx, ny, nz)) continue;
    triangles.push(t);
    planes.push(ay + (nx * ax + nz * az) / ny, -nx / ny, -nz / ny);
  }
  return { triangles: new Uint32Array(triangles), planes: new Float32Array(planes) };
}

/**
 * Sorts a house's solid triangles into grids, so that a step looks at the few beside it and never at the whole house.
 * Building it takes some milliseconds; a step then takes microseconds, however large the house.
 */
export function createHouseWalkMap(mesh: Pick<HouseMesh, 'parts' | 'bounds'> & { readonly interior?: HouseMesh['interior'] }): HouseWalkMap {
  const { min, max } = mesh.bounds;
  const [x0, z0, x1, z1] = [min[0], min[2], max[0], max[2]];
  const columns = Math.max(1, Math.ceil((x1 - x0) / CELL));
  const rows = Math.max(1, Math.ceil((z1 - z0) / CELL));
  const column = (x: number): number => Math.min(columns - 1, Math.max(0, Math.floor((x - x0) / CELL)));
  const row = (z: number): number => Math.min(rows - 1, Math.max(0, Math.floor((z - z0) / CELL)));
  const points = solidTriangles(mesh);
  const p = (index: number): number => points[index] as number;
  const cellsOf = (t: number, visit: (cell: number) => void): void => {
    const c0 = column(Math.min(p(t), p(t + 3), p(t + 6))), c1 = column(Math.max(p(t), p(t + 3), p(t + 6)));
    const r0 = row(Math.min(p(t + 2), p(t + 5), p(t + 8))), r1 = row(Math.max(p(t + 2), p(t + 5), p(t + 8)));
    for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) visit(r * columns + c);
  };
  const { triangles, planes } = flatTriangles(points);
  const flats = sortIntoCells(triangles.length, columns * rows, (flat, visit) => cellsOf(triangles[flat] as number, visit));
  const slices = createBodySlices(points, { x0, z0, x1, z1 });
  // Only sunbeams ask what lies in a direction, and most maps are never asked.
  let all: { first: Uint32Array; list: Uint32Array } | null = null;

  /** The nearest height of a flat face over one point, below or above another. */
  function level(x: number, z: number, from: number, up: boolean): number | null {
    if (x < x0 || z < z0 || x > x1 || z > z1) return null;
    const cell = row(z) * columns + column(x);
    let best: number | null = null;
    for (let i = flats.first[cell] as number, end = flats.first[cell + 1] as number; i < end; i += 1) {
      const flat = flats.list[i] as number;
      const y = (planes[flat * 3] as number) + (planes[flat * 3 + 1] as number) * x + (planes[flat * 3 + 2] as number) * z;
      if (up ? y < from || (best !== null && y >= best) : y > from || (best !== null && y <= best)) continue;
      const t = triangles[flat] as number;
      const ax = p(t) - x, az = p(t + 2) - z, bx = p(t + 3) - x, bz = p(t + 5) - z, cx = p(t + 6) - x, cz = p(t + 8) - z;
      const a = ax * bz - az * bx, b = bx * cz - bz * cx, c = cx * az - cz * ax;
      if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) best = y;
    }
    return best;
  }

  /** Whether a ray meets the triangle that starts at `t`. */
  function meets(t: number, x: number, y: number, z: number, dx: number, dy: number, dz: number): boolean {
    const [ax, ay, az] = [p(t), p(t + 1), p(t + 2)];
    const [bx, by, bz] = [p(t + 3) - ax, p(t + 4) - ay, p(t + 5) - az];
    const [cx, cy, cz] = [p(t + 6) - ax, p(t + 7) - ay, p(t + 8) - az];
    const [hx, hy, hz] = [dy * cz - dz * cy, dz * cx - dx * cz, dx * cy - dy * cx];
    const flat = bx * hx + by * hy + bz * hz;
    if (Math.abs(flat) < 1e-10) return false;
    const [sx, sy, sz] = [x - ax, y - ay, z - az];
    const u = (sx * hx + sy * hy + sz * hz) / flat;
    if (u < 0 || u > 1) return false;
    const [qx, qy, qz] = [sy * bz - sz * by, sz * bx - sx * bz, sx * by - sy * bx];
    const v = (dx * qx + dy * qy + dz * qz) / flat;
    return v >= 0 && u + v <= 1 && (cx * qx + cy * qy + cz * qz) / flat > 1e-3;
  }

  const map: HouseWalkMap = {
    bytes: points.byteLength + triangles.byteLength + planes.byteLength + flats.first.byteLength + flats.list.byteLength,
    floorUnder: (x, z, top) => level(x, z, top, false),
    ceilingOver: (x, z, bottom) => level(x, z, bottom, true),
    keepOut: slices.keepOut,
    blocks(x, y, z, dx, dy, dz) {
      all ??= sortIntoCells(points.length / 9, columns * rows, (triangle, visit) => cellsOf(triangle * 9, visit));
      const across = Math.max(Math.hypot(dx, dz), 1e-4);
      let last = -1;
      for (let along = 0; ; along += (CELL * 0.35) / across) {
        const [px, py, pz] = [x + dx * along, y + dy * along, z + dz * along];
        if (px < x0 || pz < z0 || px > x1 || pz > z1 || py > max[1] || py < min[1]) return false;
        const cell = row(pz) * columns + column(px);
        if (cell === last) continue;
        last = cell;
        for (let i = all.first[cell] as number; i < (all.first[cell + 1] as number); i += 1) if (meets((all.list[i] as number) * 9, x, y, z, dx, dy, dz)) return true;
      }
    }
  };
  return withHouseWays(map, mesh.interior?.ways ?? []);
}
