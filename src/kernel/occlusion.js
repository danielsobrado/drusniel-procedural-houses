/** Baked cavity shade: a coarse occupancy grid of the house, and a few short rays from each surface point. */
const CELL_SIZE = 0.25;
const MAX_CELLS = 65536;
const SAMPLE_BUDGET = 80000;
const RAY_STEPS = [2, 3, 4];
const STRUCTURAL_SLOTS = new Set(['stone', 'mortar', 'wood', 'roof']);

const BIAS = 512, SPAN = 1024;
const cellKey = (x, y, z) => ((x + BIAS) * SPAN + (y + BIAS)) * SPAN + (z + BIAS);

function axisFor(x, y, z) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  return axis * 2 + ((axis === 0 ? x : axis === 1 ? y : z) < 0 ? 1 : 0);
}

/** Whole-cell offsets of every step, by facing: five rays of three steps. */
const DIRECTIONS = Array.from({ length: 6 }, (_, index) => {
  const axis = Math.floor(index / 2), sign = index % 2 ? -1 : 1;
  const others = [0, 1, 2].filter((value) => value !== axis);
  return [[0, 0], [-0.75, 0], [0.75, 0], [0, -0.75], [0, 0.75]].map(([u, v]) => RAY_STEPS.map((step) => {
    const ray = [0, 0, 0];
    ray[axis] = sign * step;
    ray[others[0]] = Math.round(u * step);
    ray[others[1]] = Math.round(v * step);
    return ray;
  }));
});

function occupiedCells(parts) {
  const cells = new Set();
  const structural = parts.filter((part) => STRUCTURAL_SLOTS.has(part.slot));
  const vertexCount = structural.reduce((sum, part) => sum + part.positions.length / 3, 0);
  const triangleCount = structural.reduce((sum, part) => sum + part.indices.length / 3, 0);
  const vertexStride = Math.max(1, Math.ceil(vertexCount / SAMPLE_BUDGET));
  const triangleStride = Math.max(1, Math.ceil(triangleCount / SAMPLE_BUDGET));
  const add = (x, y, z) => cells.add(cellKey(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE), Math.floor(z / CELL_SIZE)));
  for (const { positions, indices } of structural) {
    for (let i = 0; i < positions.length; i += 3 * vertexStride) add(positions[i], positions[i + 1], positions[i + 2]);
    for (let i = 0; i + 2 < indices.length; i += 3 * triangleStride) {
      const corners = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
      const centre = [0, 1, 2].map((k) => (positions[corners[0] + k] + positions[corners[1] + k] + positions[corners[2] + k]) / 3);
      add(...centre);
      for (let side = 0; side < 3; side += 1) {
        const p = corners[side], q = corners[(side + 1) % 3];
        const dx = positions[q] - positions[p], dy = positions[q + 1] - positions[p + 1], dz = positions[q + 2] - positions[p + 2];
        const steps = Math.min(64, Math.floor(Math.hypot(dx, dy, dz) / (CELL_SIZE * 2)));
        for (let step = 1; step <= steps; step += 1) {
          const t = step / (steps + 1);
          add(positions[p] + dx * t, positions[p + 1] + dy * t, positions[p + 2] + dz * t);
        }
      }
    }
    if (cells.size > MAX_CELLS) return null;
  }
  return cells;
}

/**
 * How open each vertex is, 0 (closed in) to 255 (open), for every part.
 * A house too large for the grid is left open everywhere rather than shaded wrongly.
 *
 * @param {readonly { slot: string, positions: Float32Array, normals: Float32Array, indices: Uint32Array | Uint16Array }[]} parts
 * @returns {Uint8Array[]}
 */
export function bakeOcclusion(parts) {
  const cells = occupiedCells(parts);
  const cache = new Map();
  return parts.map(({ positions, normals }) => {
    const open = new Uint8Array(positions.length / 3).fill(255);
    if (!cells) return open;
    for (let vertex = 0, i = 0; vertex < open.length; vertex += 1, i += 3) {
      const cx = Math.floor(positions[i] / CELL_SIZE), cy = Math.floor(positions[i + 1] / CELL_SIZE), cz = Math.floor(positions[i + 2] / CELL_SIZE);
      const axis = axisFor(normals[i], normals[i + 1], normals[i + 2]);
      const key = cellKey(cx, cy, cz) * 6 + axis;
      let value = cache.get(key);
      if (value === undefined) {
        const rays = DIRECTIONS[axis];
        let hits = 0;
        for (const ray of rays) if (ray.some(([x, y, z]) => cells.has(cellKey(cx + x, cy + y, cz + z)))) hits += 1;
        value = Math.round((1 - hits / rays.length) * 255);
        cache.set(key, value);
      }
      open[vertex] = value;
    }
    return open;
  });
}
