import { vector } from './FittingClay.js';

/**
 * Rounded solids that grow into each other: distances to a surface, below zero inside it, that are blended and then made
 * into triangles once, when the thing is built. Nothing of it is left for the graphics card but a plain mesh.
 */
const { add, cross, less, unit } = vector;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v) => Math.min(1, Math.max(0, v));

/** Both solids, with a fillet of about `soft` metres where they meet. */
export function merge(a, b, soft) {
  const h = Math.max(soft - Math.abs(a - b), 0) / soft;
  return Math.min(a, b) - h * h * soft * 0.25;
}
/** The first solid without the second. */
export const carve = (a, b, soft) => -merge(-a, b, soft);

/** No two solids are blended over more metres than this. */
const WIDEST = 2;

/** A rock: an egg shape cut by `cuts` flat faces, worn along its edges. */
export function rock(clay, name, middle, radii, { cuts = 14, rough = 0.32, worn = 0.05 } = {}) {
  const faces = Array.from({ length: cuts }, (_, i) => {
    const up = 1 - (2 * (i + 0.5)) / cuts, round = i * 2.39996 + clay.random(`${name}:${i}:round`) * 1.1, flat = Math.sqrt(1 - up * up);
    const way = [Math.sin(round) * flat, up, Math.cos(round) * flat];
    return [...way, Math.hypot(way[0] * radii[0], way[1] * radii[1], way[2] * radii[2]) * (1 - rough * clay.random(`${name}:${i}`))];
  });
  const soft = Math.min(...radii) * worn, round = Math.max(...radii);
  return ([px, py, pz]) => {
    const x = px - middle[0], y = py - middle[1], z = pz - middle[2];
    // Too far to blend with anything: how far is all that is asked.
    const away = Math.hypot(x, y, z) - round;
    if (away > WIDEST) return away;
    let inside = Infinity;
    for (const [nx, ny, nz, far] of faces) inside = merge(inside, far - (nx * x + ny * y + nz * z), soft);
    return -inside;
  };
}

/** How far layers of rock stand back, each up to `out` metres and about `thick` high; they lie a little aslant. */
export function beds(clay, name, thick, out) {
  const back = Array.from({ length: 32 }, (_, n) => clay.random(`${name}:${n}`) * out);
  return ([x, y, z]) => {
    const s = y / thick + x * 0.16 / thick - z * 0.11 / thick + 64, n = Math.floor(s), t = s - n, a = back[n % 32], b = back[(n + 1) % 32];
    return t < 0.75 ? a : a + (b - a) * (t - 0.75) * 4;
  };
}

/** A limb from place to place, as thick at each as it is told. */
export function limb(points, radii) {
  const parts = points.slice(1).map((b, i) => { const a = points[i], along = less(b, a); return { a, along, square: dot(along, along) || 1, from: radii[i], more: radii[i + 1] - radii[i] }; });
  return ([x, y, z]) => {
    let near = Infinity;
    for (const { a, along, square, from, more } of parts) {
      const u = x - a[0], v = y - a[1], w = z - a[2], t = clamp((u * along[0] + v * along[1] + w * along[2]) / square);
      near = Math.min(near, Math.hypot(u - along[0] * t, v - along[1] * t, w - along[2] * t) - from - more * t);
    }
    return near;
  };
}

/** Cosine of the angle at which a corner of rock counts as an edge. */
const CREASE = 0.94;
/** Cells in a block that is passed over at once when the surface is far from its middle. */
const BLOCK = 4;

/**
 * The surface of a solid as triangles, by surface nets: one corner in each cell that it passes, drawn onto the surface.
 * `each(corners, normals)` gets every triangle. The box has to be larger than what is to be seen; a solid is left open where it leaves it.
 */
export function skin(field, low, high, cell, each) {
  const [nx, ny, nz] = low.map((v, k) => Math.ceil((high[k] - v) / cell) + 1);
  const grid = new Float32Array(nx * ny * nz), index = (i, j, k) => i + nx * (j + ny * k);
  const at = (i, j, k) => [low[0] + i * cell, low[1] + j * cell, low[2] + k * cell];
  // Blended and layered distances may rise a little faster than one metre in a metre.
  const clear = BLOCK * cell * 0.87 * 1.6;
  for (let k = 0; k < nz; k += BLOCK) for (let j = 0; j < ny; j += BLOCK) for (let i = 0; i < nx; i += BLOCK) {
    const middle = field(at(i + BLOCK / 2, j + BLOCK / 2, k + BLOCK / 2)), far = Math.abs(middle) > clear;
    for (let c = k; c < Math.min(nz, k + BLOCK); c += 1) for (let b = j; b < Math.min(ny, j + BLOCK); b += 1) for (let a = i; a < Math.min(nx, i + BLOCK); a += 1)
      grid[index(a, b, c)] = far ? middle : field(at(a, b, c));
  }
  /** Which way it rises, from four places round a point. */
  const slope = (p) => {
    const e = cell * 0.3, way = [0, 0, 0];
    for (const [x, y, z] of [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]]) {
      const v = field([p[0] + x * e, p[1] + y * e, p[2] + z * e]) / (4 * e);
      way[0] += x * v; way[1] += y * v; way[2] += z * v;
    }
    return { way, steep: Math.max(0.3, Math.hypot(...way)) };
  };
  const corners = new Map();
  const corner = (i, j, k) => {
    const key = index(i, j, k);
    let made = corners.get(key);
    if (made) return made;
    const sum = [0, 0, 0];
    let count = 0;
    for (let axis = 0; axis < 3; axis += 1) for (let n = 0; n < 4; n += 1) {
      const from = [0, 0, 0];
      from[(axis + 1) % 3] = n & 1; from[(axis + 2) % 3] = n >> 1;
      const to = [...from]; to[axis] = 1;
      const a = grid[index(i + from[0], j + from[1], k + from[2])], b = grid[index(i + to[0], j + to[1], k + to[2])];
      if (a < 0 === b < 0) continue;
      from[axis] = a / (a - b);
      for (let m = 0; m < 3; m += 1) sum[m] += from[m];
      count += 1;
    }
    let point = at(i + sum[0] / count, j + sum[1] / count, k + sum[2] / count);
    const { way, steep } = slope(point), off = field(point) / (steep * steep);
    const step = Math.min(1, (cell * 0.5) / (Math.abs(off) * steep || 1));
    point = add(point, way, -off * step);
    made = { point, normal: unit(slope(point).way) };
    corners.set(key, made);
    return made;
  };
  const size = [nx, ny, nz];
  for (let k = 0; k < nz; k += 1) for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) {
    const here = grid[index(i, j, k)] < 0, spot = [i, j, k];
    for (let axis = 0; axis < 3; axis += 1) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      if (spot[axis] + 1 >= size[axis] || spot[u] < 1 || spot[v] < 1 || spot[u] + 1 >= size[u] || spot[v] + 1 >= size[v]) continue;
      const next = [...spot]; next[axis] += 1;
      if (here === grid[index(...next)] < 0) continue;
      const four = [[1, 1], [0, 1], [0, 0], [1, 0]].map(([du, dv]) => { const c = [...spot]; c[u] -= du; c[v] -= dv; return corner(...c); });
      if (!here) four.reverse();
      const [a, b, c, d] = four, across = (p, q) => Math.hypot(...less(p.point, q.point));
      for (const three of across(a, c) <= across(b, d) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]])
        each(three.map(({ point }) => point), three.map(({ normal }) => normal));
    }
  }
}

/** Texture places of a triangle, in metres, looked at along the axis that it faces most. */
function boxUvs(points, [normal]) {
  const [x, y, z] = normal.map(Math.abs);
  return points.map((p) => (y > x && y > z ? [p[0], p[2]] : x > z ? [p[2], p[1]] : [p[0], p[1]]));
}

/**
 * Makes a blended solid of one stuff. Hollows and seams are darker, `deep` metres from open air; `uvs` lays the grain, and
 * `crisp` keeps the edges that rock breaks along.
 */
export function form(clay, stuff, field, [low, high], cell, color, { deep = 0.7, uvs = boxUvs, crisp = false } = {}) {
  const shades = new Map();
  const tint = (point, normal) => {
    let made = shades.get(point);
    if (!made) shades.set(point, made = vector.shade(typeof color === 'function' ? color(point) : color, 0.5 + 0.5 * clamp(field(add(point, normal, deep)) / deep)));
    return made;
  };
  skin(field, low, high, cell, (points, normals) => {
    const flat = unit(cross(less(points[1], points[0]), less(points[2], points[0])));
    clay.triangle(stuff, ...points, points.map((p, i) => tint(p, normals[i])), uvs(points, [flat]), crisp ? normals.map((n) => (dot(n, flat) < CREASE ? flat : n)) : normals);
  });
}
