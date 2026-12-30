import { vector } from './FittingClay.js';
import { form, limb, merge } from './blended.js';

const BARK = [0.8, 0.82, 0.76], LEAF = [0.075, 0.13, 0.028], NEEDLE = [0.035, 0.085, 0.03], MOSS = [0.1, 0.15, 0.03];
const { cross, less, shade, unit } = vector;
/** Share of a bough that grows out of the trunk as one piece with it; the rest is a plain round stick. */
const GROWN = 0.45;

/** An old tree of the swamp: roots that stand in the mud, a bent trunk, and beards of moss on its boughs. */
function tree(clay, { height, crown, moss }) {
  const lean = clay.between('lean', -0.12, 0.12), thick = height * 0.06, bark = (key) => clay.tone(BARK, key, 0.14);
  const trunk = Array.from({ length: 7 }, (_, i) => { const s = i / 6; return [lean * height * s * s + Math.sin(s * 5 + lean * 9) * 0.16, height * 0.72 * s - 0.1, Math.cos(s * 4) * 0.14]; });
  const limbs = [[trunk, trunk.map((_, i) => thick * (0.5 * (1 - i / 6) ** 3 + 0.95 - i * 0.07))]];
  const roots = 8;
  for (let i = 0; i < roots; i += 1) {
    const a = ((i + clay.random(`root:${i}`) * 0.6) / roots) * Math.PI * 2, reach = thick * clay.between(`root-long:${i}`, 2.6, 4.6), [dx, dz] = [Math.sin(a), Math.cos(a)];
    const bend = (clay.random(`root-bend:${i}`) - 0.5) * 0.9;
    const at = (share, y) => [trunk[0][0] + (dx + dz * bend * share) * reach * share, y, trunk[0][2] + (dz - dx * bend * share) * reach * share];
    limbs.push([[at(0.1, thick * 3.4), at(0.3, thick * 1.35), at(0.58, thick * 0.42), at(1, -thick * 0.2)], [thick * 0.3, thick * 0.4, thick * 0.32, thick * 0.2]]);
  }
  const boughs = Math.round(5 + crown * 3);
  for (let i = 0; i < boughs; i += 1) {
    const from = trunk[3 + (i % 4)], a = (i / boughs) * Math.PI * 2 * 1.6 + clay.random(`bough:${i}`), reach = height * clay.between(`bough-long:${i}`, 0.2, 0.36), rise = height * clay.between(`bough-rise:${i}`, 0.03, 0.2);
    const at = (share) => [from[0] + Math.sin(a + share * 0.5) * reach * share, from[1] + rise * share ** 0.7, from[2] + Math.cos(a + share * 0.5) * reach * share];
    const wide = (share) => thick * (0.5 - share * 0.43);
    limbs.push([[at(0), at(GROWN / 2), at(GROWN)], [wide(0), wide(GROWN / 2), wide(GROWN)]]);
    clay.tube('wood', [at(GROWN * 0.8), at(0.7), at(1)], [wide(GROWN * 0.8), wide(0.7), wide(1)], bark(`bough:${i}`), 6);
    for (const share of [0.62, 1]) {
      const p = at(share), r = height * crown * clay.between(`leaf:${i}:${share}`, 0.085, 0.15);
      if (crown > 0) foliage(clay, [p[0], p[1] + r * 0.3, p[2]], r, `leaf:${i}:${share}`);
      if (moss > 0) beard(clay, p, height * moss * clay.between(`moss:${i}:${share}`, 0.08, 0.2), `moss:${i}:${share}`);
    }
  }
  grown(clay, limbs, thick, bark('trunk'));
  if (crown > 0) foliage(clay, [trunk[6][0], height * 0.8, trunk[6][2]], height * crown * 0.17, 'top');
}

/** Trunk, roots and boughs as one piece of wood that flares where they part. */
function grown(clay, limbs, thick, color) {
  const parts = limbs.map(([points, radii]) => ({ near: limb(points, radii), first: points[0], along: unit(less(points.at(-1), points[0])) }));
  const field = (p) => { let near = Infinity; for (const part of parts) near = merge(near, part.near(p), thick * 0.75); return near; };
  const all = limbs.flatMap(([points]) => points), end = (pick, more) => [0, 1, 2].map((k) => pick(...all.map((p) => p[k])) + more);
  const low = end(Math.min, -thick * 1.7);
  low[1] = -0.3;
  /** The grain follows whichever limb is nearest, laid on from the side that the wood faces most. */
  const uvs = (points, [normal]) => {
    const middle = [0, 1, 2].map((k) => (points[0][k] + points[1][k] + points[2][k]) / 3);
    const { first, along } = parts.reduce((best, part) => { const near = part.near(middle); return near < best.near ? { ...part, near } : best; }, { near: Infinity });
    const u = unit(cross(along, Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(along, u), on = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const across = Math.abs(on(normal, u)) > Math.abs(on(normal, v)) ? v : u;
    return points.map((p) => { const from = less(p, first); return [on(from, across), on(from, along)]; });
  };
  form(clay, 'wood', field, [low, end(Math.max, thick * 1.7)], thick * 0.34, color, { deep: thick * 0.8, uvs });
}

/** A head of leaves: many small blades that all look outward, so that light falls on it as on one round thing. */
function foliage(clay, [x, y, z], radius, name) {
  const count = Math.round(70 + radius * 60);
  for (let i = 0; i < count; i += 1) {
    const up = 1 - (2 * (i + 0.5)) / count, round = i * 2.39996, flat = Math.sqrt(1 - up * up), r = radius * clay.between(`${name}:${i}:r`, 0.62, 1.08);
    const way = [Math.sin(round) * flat, up, Math.cos(round) * flat], p = [x + way[0] * r * 1.35, y + way[1] * r * 0.62, z + way[2] * r * 1.35];
    const s = 0.13 + radius * 0.1, spin = clay.random(`${name}:${i}:spin`) * Math.PI, [c, k] = [Math.cos(spin) * s, Math.sin(spin) * s];
    const [u, v] = [[way[2] || 0.01, 0.15, -way[0]], [0.2 * way[0], 0.75, 0.2 * way[2]]];
    const corner = (a, b) => [0, 1, 2].map((n) => p[n] + u[n] * a + v[n] * b);
    clay.quad('soft', corner(-c, -k), corner(k, -c), corner(c, k), corner(-k, c), shade(clay.tone(LEAF, `${name}:${i}`, 0.3), 0.55 + (up + 1) * 0.42), undefined, Array(4).fill(way));
  }
}

function beard(clay, [x, y, z], drop, name) {
  for (let i = 0; i < 4; i += 1) {
    const [dx, dz] = [clay.random(`${name}:${i}:x`) - 0.5, clay.random(`${name}:${i}:z`) - 0.5], long = drop * clay.between(`${name}:${i}`, 0.6, 1.3), w = 0.05;
    const top = [x + dx * 0.5, y - 0.02, z + dz * 0.5];
    clay.quad('soft', [top[0] - w, top[1], top[2]], [top[0] + w, top[1], top[2]], [top[0] + w * 0.6, top[1] - long * 0.6, top[2] + 0.04], [top[0] - w * 0.7, top[1] - long * 0.6, top[2]], shade(MOSS, 1.15));
    clay.triangle('soft', [top[0] - w * 0.7, top[1] - long * 0.6, top[2]], [top[0] + w * 0.6, top[1] - long * 0.6, top[2] + 0.04], [top[0], top[1] - long, top[2] + 0.02], MOSS);
  }
}

/** A fir: skirts of boughs, each wider than the one above. */
function fir(clay, { height: h }) {
  clay.tube('wood', [[0, -0.1, 0], [0, h * 0.3, 0], [0, h * 0.95, 0]], [h * 0.03, h * 0.024, h * 0.004], clay.tone(BARK, 'trunk'), 7);
  const skirts = Math.max(5, Math.round(h * 1.1));
  for (let row = 0; row < skirts; row += 1) {
    const s = row / skirts, y = h * (0.13 + 0.84 * s), reach = h * 0.23 * (1 - s) ** 0.85 + 0.08, count = Math.round(9 + (1 - s) * 9);
    for (let i = 0; i < count; i += 1) {
      const key = `bough:${row}:${i}`, a = ((i + (row % 2) * 0.5 + clay.random(key) * 0.4) / count) * Math.PI * 2, long = reach * clay.between(`${key}:l`, 0.82, 1.12), [dx, dz] = [Math.sin(a), Math.cos(a)];
      const drop = long * 0.42, wide = long * 0.3 + 0.05, tint = clay.tone(NEEDLE, key, 0.3);
      const at = (d, across, up) => [dx * d + dz * across, y + up, dz * d - dx * across], way = [dx * 0.6, 0.75, dz * 0.6];
      clay.quad('soft', at(0, 0, h * 0.07), at(long * 0.62, -wide, -drop * 0.55), at(long, 0, -drop), at(long * 0.62, wide, -drop * 0.55), shade(tint, 0.75 + s * 0.45), undefined, Array(4).fill(way));
    }
  }
}

export const TREES = Object.freeze({
  'swamp-tree': { build: tree, numbers: { height: [8, 1.5, 20], crown: [1, 0, 2], moss: [1, 0, 2] } },
  fir: { build: fir, numbers: { height: [7, 1, 24] } },
});
