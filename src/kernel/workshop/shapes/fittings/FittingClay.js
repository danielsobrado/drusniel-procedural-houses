import { placeShapePoint } from '../ShapePaths.js';
import { shapeRandom } from '../ShapeMesh.js';

const TURN = Math.PI * 2;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const shade = (color, k) => [color[0] * k, color[1] * k, color[2] * k];
export const vector = Object.freeze({ add, less, cross, long, unit, shade });

/** Which buffer of a shape each stuff goes to. Leaves, cloth, bone and rope share one, that takes any colour and that nobody walks into. */
const BUFFERS = Object.freeze({ wood: 'inserts', stone: 'trim', iron: 'metal', soft: 'foliage', glow: 'glow', water: 'water', roof: 'roof' });
export const FITTING_FAMILIES = Object.freeze(Object.values(BUFFERS));

/** What a fitting is formed from. All places are metres in its own frame: x to the right, y up, z to the front. */
export class FittingClay {
  constructor(meshes, primitive, item, seed) {
    this.meshes = meshes;
    this.primitive = primitive;
    this.item = item;
    this.seed = seed;
    const turn = (item.turn * Math.PI) / 180;
    this.cos = Math.cos(turn);
    this.sin = Math.sin(turn);
    const angle = (primitive.rotation * Math.PI) / 180 + turn;
    this.facing = [Math.cos(angle), Math.sin(angle)];
  }

  /** A number from 0 to 1 that stays the same for the same name. */
  random(name) {
    return shapeRandom(this.seed, this.primitive.id, this.item.key, name);
  }

  between(name, low, high) {
    return low + (high - low) * this.random(name);
  }

  /** A colour, a little lighter or darker for each name. */
  tone(color, name, spread = 0.16) {
    return shade(color, 1 + (this.random(`tone-${name}`) - 0.5) * 2 * spread);
  }

  /** From the frame of the fitting to that of the house. */
  world([x, y, z]) {
    const { at, size } = this.item;
    const [u, v] = [x * size, z * size];
    const [wx, wz] = placeShapePoint(this.primitive, [at[0] + u * this.cos - v * this.sin, at[1] + u * this.sin + v * this.cos]);
    return [wx, this.primitive.elevation + this.item.y + y * size, wz];
  }

  way([x, y, z]) {
    return [x * this.facing[0] - z * this.facing[1], y, x * this.facing[1] + z * this.facing[0]];
  }

  triangle(stuff, a, b, c, color, uvs, normals) {
    this.meshes[BUFFERS[stuff]].triangle(this.world(a), this.world(b), this.world(c), color, uvs, normals?.map((n) => this.way(n)));
  }

  quad(stuff, a, b, c, d, color, uvs, normals) {
    this.meshes[BUFFERS[stuff]].quad(this.world(a), this.world(b), this.world(c), this.world(d), color, uvs, normals?.map((n) => this.way(n)));
  }

  /** A block by its middle and three half edges, the first of them along its grain. */
  block(stuff, middle, along, up, out, color) {
    const corner = (x, y, z) => add(add(add(middle, along, x), up, y), out, z);
    const [l, h, d] = [long(along) * 2, long(up) * 2, long(out) * 2];
    const face = (points, wide, tall) => this.quad(stuff, ...points, color, [[0, 0], [wide, 0], [wide, tall], [0, tall]]);
    // Corners go round so that the grain, which is the second coordinate, runs along the block.
    const right = cross(along, up)[0] * out[0] + cross(along, up)[1] * out[1] + cross(along, up)[2] * out[2] > 0;
    const side = (points, wide, tall) => face(right ? points : [points[1], points[0], points[3], points[2]], wide, tall);
    side([corner(-1, 1, 1), corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1)].map((p) => p), h, l);
    side([corner(-1, -1, -1), corner(-1, 1, -1), corner(1, 1, -1), corner(1, -1, -1)], h, l);
    side([corner(-1, 1, -1), corner(-1, 1, 1), corner(1, 1, 1), corner(1, 1, -1)], d, l);
    side([corner(-1, -1, 1), corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1)], d, l);
    side([corner(1, -1, 1), corner(1, -1, -1), corner(1, 1, -1), corner(1, 1, 1)], d, h);
    side([corner(-1, -1, -1), corner(-1, -1, 1), corner(-1, 1, 1), corner(-1, 1, -1)], d, h);
  }

  /** A block that stands straight, turned about its own middle. */
  box(stuff, middle, [w, h, d], color, turn = 0) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const sides = [[c * w / 2, 0, s * w / 2], [0, h / 2, 0], [-s * d / 2, 0, c * d / 2]];
    // The grain runs along the longest edge.
    const first = [w, h, d].indexOf(Math.max(w, h, d));
    this.block(stuff, middle, sides[first], sides[(first + 1) % 3], sides[(first + 2) % 3], color);
  }

  /** A board from one place to another, `width` across and `thick` through; `flat` is the way its broad side looks. */
  board(stuff, a, b, width, thick, color, flat = [0, 1, 0]) {
    const along = less(b, a);
    const across = unit(cross(flat, along));
    const up = unit(cross(along, across));
    this.block(stuff, add(a, along, 0.5), shade(along, 0.5), shade(across, width / 2), shade(up, thick / 2), color);
  }

  /** Something round that follows a line, as thick at each place as it is told: poles, trunks, ropes, horns. */
  tube(stuff, line, thick, color, sides = 7) {
    const rings = [];
    let u = null;
    line.forEach((point, i) => {
      const along = unit(less(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]));
      const from = u ?? (Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const v = unit(cross(along, from));
      u = unit(cross(v, along));
      const radius = Array.isArray(thick) ? thick[i] : thick;
      rings.push(Array.from({ length: sides }, (_, k) => {
        const [c, s] = [Math.cos((k / sides) * TURN), Math.sin((k / sides) * TURN)];
        const normal = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
        return { normal, point: add(point, normal, radius) };
      }));
    });
    const around = (Array.isArray(thick) ? Math.max(...thick) : thick) * TURN;
    let run = 0;
    for (let i = 1; i < rings.length; i += 1) {
      const next = run + long(less(line[i], line[i - 1]));
      for (let k = 0; k < sides; k += 1) {
        const [a, b, c, d] = [rings[i - 1][k], rings[i - 1][(k + 1) % sides], rings[i][(k + 1) % sides], rings[i][k]];
        const [x0, x1] = [(k / sides) * around, ((k + 1) / sides) * around];
        const tint = typeof color === 'function' ? color(i / (rings.length - 1), k / sides) : color;
        this.quad(stuff, a.point, b.point, c.point, d.point, tint, [[x0, run], [x1, run], [x1, next], [x0, next]], [a.normal, b.normal, c.normal, d.normal]);
      }
      run = next;
    }
    for (const [ring, middle, first] of [[rings[0], line[0], true], [rings.at(-1), line.at(-1), false]]) {
      const tint = shade(typeof color === 'function' ? color(first ? 0 : 1, 0) : color, 1.15);
      for (let k = 0; k < sides; k += 1) {
        const pair = [ring[k].point, ring[(k + 1) % sides].point];
        this.triangle(stuff, middle, ...(first ? pair.reverse() : pair), tint);
      }
    }
  }

  pole(stuff, a, b, radius, color, sides = 7, tip = radius) {
    this.tube(stuff, [a, b], [radius, tip], color, sides);
  }

  /** Turned about an upright axis: `profile` is [radius, height] from the bottom up, and back down inside a hollow thing. */
  lathe(stuff, [x, y, z], profile, color, sides = 12, whole = 1) {
    const point = ([radius, high], k) => [x + Math.sin((k / sides) * TURN * whole) * radius, y + high, z + Math.cos((k / sides) * TURN * whole) * radius];
    for (let i = 1; i < profile.length; i += 1) {
      const [low, high] = [profile[i - 1], profile[i]];
      const slope = unit([high[1] - low[1], low[0] - high[0], 0]);
      const normal = (k) => [Math.sin((k / sides) * TURN * whole) * slope[0], slope[1], Math.cos((k / sides) * TURN * whole) * slope[0]];
      for (let k = 0; k < sides; k += 1) {
        this.quad(stuff, point(low, k), point(low, k + 1), point(high, k + 1), point(high, k), typeof color === 'function' ? color(i, k) : color, undefined, [normal(k), normal(k + 1), normal(k + 1), normal(k)]);
      }
    }
  }

  /** A lump: an egg shape with dents. */
  blob(stuff, middle, [rx, ry, rz], color, { name = 'blob', dents = 0.08, sides = 9, rows = 6, turn = 0, tip = 0 } = {}) {
    const [c, s, tc, ts] = [Math.cos(turn), Math.sin(turn), Math.cos(tip), Math.sin(tip)];
    const set = ([x, y, z]) => { const [u, v] = [x * tc - y * ts, x * ts + y * tc]; return [u * c - z * s, v, u * s + z * c]; };
    const at = (row, k) => {
      const [up, round] = [(row / rows) * Math.PI, ((k % sides) / sides) * TURN];
      const way = [Math.sin(up) * Math.sin(round), -Math.cos(up), Math.sin(up) * Math.cos(round)];
      const r = 1 + (row === 0 || row === rows ? 0 : (this.random(`${name}:${row}:${k % sides}`) - 0.5) * 2 * dents);
      return { point: add(middle, set([way[0] * rx * r, way[1] * ry * r, way[2] * rz * r])), normal: unit(set([way[0] / rx, way[1] / ry, way[2] / rz])) };
    };
    for (let row = 0; row < rows; row += 1) for (let k = 0; k < sides; k += 1) {
      const four = [at(row, k), at(row, k + 1), at(row + 1, k + 1), at(row + 1, k)];
      this.quad(stuff, ...four.map(({ point }) => point), typeof color === 'function' ? color(row / rows, k / sides) : color, undefined, four.map(({ normal }) => normal));
    }
  }

  /** A skin over a net of places: `form` gives a place for two shares from 0 to 1. Seen from both sides. */
  sheet(stuff, form, columns, rows, color, both = stuff !== 'soft') {
    for (let i = 0; i < columns; i += 1) for (let j = 0; j < rows; j += 1) {
      const four = [form(i / columns, j / rows), form((i + 1) / columns, j / rows), form((i + 1) / columns, (j + 1) / rows), form(i / columns, (j + 1) / rows)];
      const tint = typeof color === 'function' ? color((i + 0.5) / columns, (j + 0.5) / rows) : color;
      this.quad(stuff, ...four, tint);
      if (both) this.quad(stuff, ...four.toReversed(), tint);
    }
  }

  /** The middle and the turn of `count` things strewn over a round place, none of them in the middle of another. */
  strewn(name, count, radius, apart = 0.6) {
    const places = [];
    for (let i = 0; i < count * 6 && places.length < count; i += 1) {
      const [away, round] = [Math.sqrt(this.random(`${name}-away:${i}`)) * radius, this.random(`${name}-round:${i}`) * TURN];
      const place = { x: Math.sin(round) * away, z: Math.cos(round) * away, turn: this.random(`${name}-turn:${i}`) * TURN, key: `${name}:${i}` };
      if (places.every((other) => Math.hypot(other.x - place.x, other.z - place.z) > apart)) places.push(place);
    }
    return places;
  }
}

/** The points a line passes, `step` metres apart, rounded at its corners when it is `soft`. */
export function followLine(points, step, soft = false, closed = false) {
  const count = closed ? points.length : points.length - 1;
  const corner = (i) => (closed ? points[((i % points.length) + points.length) % points.length] : points[Math.min(points.length - 1, Math.max(0, i))]);
  const dense = [];
  for (let i = 0; i < count; i += 1) {
    const [p, a, b, q] = [corner(i - 1), corner(i), corner(i + 1), corner(i + 2)];
    const pieces = soft ? 12 : 1;
    for (let k = 0; k < pieces; k += 1) {
      const t = k / pieces;
      dense.push([0, 1].map((n) => (soft
        ? 0.5 * (2 * a[n] + (b[n] - p[n]) * t + (2 * p[n] - 5 * a[n] + 4 * b[n] - q[n]) * t * t + (3 * a[n] - p[n] - 3 * b[n] + q[n]) * t ** 3)
        : a[n])));
    }
  }
  dense.push(closed ? dense[0] : points.at(-1));
  const runs = [0];
  for (let i = 1; i < dense.length; i += 1) runs.push(runs[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const length = runs.at(-1), parts = Math.max(1, Math.round(length / step));
  let i = 1;
  return Array.from({ length: parts + 1 }, (_, part) => {
    const run = (length * part) / parts;
    while (i < runs.length - 1 && runs[i] < run) i += 1;
    const [a, b] = [dense[i - 1], dense[i]];
    const gap = runs[i] - runs[i - 1] || 1, t = (run - runs[i - 1]) / gap;
    const [dx, dz] = [(b[0] - a[0]) / gap, (b[1] - a[1]) / gap];
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx, dz, run };
  });
}
