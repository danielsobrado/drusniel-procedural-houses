import type { HouseMesh, HouseSlot } from './HouseMesh';

/** What a body can walk into. */
const SOLID: ReadonlySet<HouseSlot> = new Set(['stone', 'mortar', 'wood', 'roof', 'recess']);

export interface HouseCollision {
  /** All solid triangles as one mesh, for a physics engine. */
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

/** One triangle mesh of everything solid. Give it the `middle` level: near detail only slows physics down. */
export function createHouseCollision(mesh: Pick<HouseMesh, 'parts'>): HouseCollision {
  const solid = mesh.parts.filter(({ slot }) => SOLID.has(slot));
  const positions = new Float32Array(solid.reduce((sum, part) => sum + part.positions.length, 0));
  const indices = new Uint32Array(solid.reduce((sum, part) => sum + part.indices.length, 0));
  let vertex = 0;
  let index = 0;
  for (const part of solid) {
    positions.set(part.positions, vertex * 3);
    for (const value of part.indices) {
      indices[index] = value + vertex;
      index += 1;
    }
    vertex += part.positions.length / 3;
  }
  return { positions, indices };
}

/** Walls seen from above: `[x0, z0, x1, z1]` in metres for each piece of wall. */
export type HouseWallSegments = Float32Array;

const SLICES = [0.45, 0.95, 1.5];
const SHORTEST = 0.02;

/** Cuts the solid mesh at knee, hip and head height. Enough to keep a walker out, without a physics engine. */
export function createHouseWallSegments(mesh: Pick<HouseMesh, 'parts'>, heights: readonly number[] = SLICES): HouseWallSegments {
  const segments: number[] = [];
  const seen = new Set<string>();
  const { positions, indices } = createHouseCollision(mesh);
  for (const height of heights) {
    for (let i = 0; i < indices.length; i += 3) {
      const cut: number[] = [];
      for (let k = 0; k < 3; k += 1) {
        const a = (indices[i + k] as number) * 3;
        const b = (indices[i + ((k + 1) % 3)] as number) * 3;
        const ya = (positions[a + 1] as number) - height;
        const yb = (positions[b + 1] as number) - height;
        if (ya < 0 === yb < 0) continue;
        const t = ya / (ya - yb);
        cut.push(
          (positions[a] as number) + ((positions[b] as number) - (positions[a] as number)) * t,
          (positions[a + 2] as number) + ((positions[b + 2] as number) - (positions[a + 2] as number)) * t
        );
      }
      const [x0, z0, x1, z1] = cut;
      if (x0 === undefined || z0 === undefined || x1 === undefined || z1 === undefined) continue;
      if (Math.hypot(x1 - x0, z1 - z0) < SHORTEST) continue;
      const key = [x0, z0, x1, z1].map((value) => Math.round(value * 50)).join();
      if (seen.has(key)) continue;
      seen.add(key);
      segments.push(x0, z0, x1, z1);
    }
  }
  return new Float32Array(segments);
}

/** Moves a walker out of the walls. `x` and `z` are in the house's own frame. */
export function pushOutOfWalls(segments: HouseWallSegments, x: number, z: number, radius: number): [number, number] {
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 3; pass += 1) {
    let moved = false;
    for (let i = 0; i < segments.length; i += 4) {
      const ax = segments[i] as number;
      const az = segments[i + 1] as number;
      const dx = (segments[i + 2] as number) - ax;
      const dz = (segments[i + 3] as number) - az;
      const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
      const ox = px - ax - dx * t;
      const oz = pz - az - dz * t;
      const distance = Math.hypot(ox, oz);
      if (distance >= radius || distance < 1e-6) continue;
      px += (ox / distance) * (radius - distance);
      pz += (oz / distance) * (radius - distance);
      moved = true;
    }
    if (!moved) break;
  }
  return [px, pz];
}
