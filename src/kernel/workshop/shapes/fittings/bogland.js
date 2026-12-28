import { followLine, vector } from './FittingClay.js';

const WOOD = [1.15, 1.1, 1.02], BARK = [0.8, 0.82, 0.76], CUT = [1.9, 1.75, 1.5], ROPE = [0.3, 0.23, 0.13];
const REED = [0.13, 0.19, 0.045], PAD = [0.085, 0.17, 0.035], MOSS = [0.1, 0.15, 0.03];
const { shade } = vector;

/** Still or flowing water, laid over the ground: a pool by its bank, or a stream along a line. */
function water(clay, { at, points, width, depth, bank, flow }) {
  const local = points.map(([x, z]) => [x - at[0], z - at[1]]), y = 0.045, tint = [flow === 'stream' ? 0.25 : 1, 1, 1];
  if (flow === 'stream') {
    const line = followLine(local, 0.9, true);
    const edge = (p, side, out) => { const half = width / 2 + out + Math.sin(p.run * 0.9 + side) * 0.18; return [p.x - p.dz * side * half, 0, p.z + p.dx * side * half]; };
    for (let i = 1; i < line.length; i += 1) {
      const [a, b] = [line[i - 1], line[i]], lift = (p, over) => [p[0], over, p[2]];
      clay.quad('water', lift(edge(a, -1, 0), y), lift(edge(a, 1, 0), y), lift(edge(b, 1, 0), y), lift(edge(b, -1, 0), y), tint, undefined, Array(4).fill([0, 1, 0]));
      if (bank > 0) for (const side of [-1, 1]) if (clay.random(`bank:${i}:${side}`) < 0.86) {
        const p = edge(a, side, 0.25), r = clay.between(`bank-size:${i}:${side}`, 0.3, 0.62) * bank;
        const grey = clay.between(`bank-tone:${i}:${side}`, 0.8, 1.25);
        clay.blob('stone', [p[0], r * 0.22, p[2]], [r * 1.2, r * 0.75, r], (up) => shade([1, 1, 0.94], grey * (up < 0.4 ? 0.7 : 1)), { name: `bank:${i}:${side}`, dents: 0.17, sides: 7, rows: 5, turn: i });
      }
    }
    return;
  }
  const shore = (points.length > 2 ? followLine(local, 0.8, true, true).slice(0, -1).map(({ x, z }) => [x, z])
    : Array.from({ length: 40 }, (_, i) => [Math.sin((i / 40) * Math.PI * 2) * width / 2, Math.cos((i / 40) * Math.PI * 2) * depth / 2]));
  const middle = [0, 1].map((k) => shore.reduce((sum, p) => sum + p[k], 0) / shore.length);
  const ragged = shore.map(([x, z], i) => { const k = 1 + (Math.sin(i * 1.7) * 0.5 + clay.random(`shore:${i}`) - 0.5) * 0.045; return [middle[0] + (x - middle[0]) * k, y, middle[1] + (z - middle[1]) * k]; });
  const turns = ragged.reduce((sum, a, i) => { const b = ragged[(i + 1) % ragged.length]; return sum + a[2] * b[0] - b[2] * a[0]; }, 0);
  ragged.forEach((a, i) => {
    const pair = [a, ragged[(i + 1) % ragged.length]];
    clay.triangle('water', [middle[0], y, middle[1]], ...(turns > 0 ? pair : pair.reverse()), tint, undefined, Array(3).fill([0, 1, 0]));
  });
}

function pads(clay, { radius, count }) {
  for (const { x, z, turn, key } of clay.strewn('pad', count, radius, 0.34)) {
    const r = clay.between(`${key}:r`, 0.12, 0.27), y = 0.06 + clay.random(`${key}:y`) * 0.015, tint = clay.tone(PAD, key, 0.35), n = 9;
    const at = (k) => { const a = turn + 0.25 + ((Math.PI * 2 - 0.5) * k) / n; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; };
    for (let k = 0; k < n; k += 1) clay.triangle('soft', [x, y, z], at(k), at(k + 1), tint, undefined, Array(3).fill([0, 1, 0]));
    if (clay.random(`${key}:bloom`) < 0.12) clay.lathe('soft', [x, y, z], [[0.02, 0], [0.07, 0.05], [0.09, 0.1]], [0.75, 0.5, 0.6], 6);
  }
}

function reeds(clay, { radius, count, height }) {
  for (const { x, z, turn, key } of clay.strewn('reed', count, radius, 0.09)) {
    const h = height * clay.between(`${key}:h`, 0.6, 1.1), lean = clay.between(`${key}:lean`, 0.08, 0.34) * h, [dx, dz] = [Math.sin(turn), Math.cos(turn)];
    const tint = clay.tone(REED, key, 0.35), at = (share) => [x + dx * lean * share * share, h * share, z + dz * lean * share * share];
    if (clay.random(`${key}:tail`) < 0.3) {
      clay.tube('soft', [at(0), at(0.5), at(1)], [0.012, 0.01, 0.008], tint, 4);
      clay.tube('soft', [at(0.8), at(0.82), at(0.95), at(0.97)], [0.01, 0.035, 0.035, 0.01], [0.11, 0.05, 0.022], 6);
      continue;
    }
    const wide = 0.022, across = [dz * wide, 0, -dx * wide];
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = [at(i / 3), at((i + 1) / 3)], [w0, w1] = [1 - i / 3.2, 1 - (i + 1) / 3.05];
      const side = (p, k) => [p[0] + across[0] * k, p[1], p[2] + across[2] * k];
      clay.quad('soft', side(a, -w0), side(a, w0), side(b, w1), side(b, -w1), shade(tint, 0.6 + i * 0.25));
    }
  }
}

const CAPS = [[0.1, 0.55, 0.42], [0.36, 0.14, 0.5], [0.8, 0.5, 0.08]];
function mushrooms(clay, { radius, count, tint }) {
  for (const { x, z, key } of clay.strewn('cap', count, radius, 0.12)) {
    const h = clay.between(`${key}:h`, 0.12, 0.4), r = h * clay.between(`${key}:r`, 0.38, 0.6);
    const color = clay.tone(tint ?? CAPS[Math.floor(clay.random(`${key}:kind`) * 3)], key, 0.2);
    clay.pole('soft', [x, 0, z], [x, h, z], h * 0.09, [0.5, 0.47, 0.36], 5, h * 0.06);
    clay.lathe('soft', [x, h, z], [[0.01, -0.01], [r, -r * 0.18], [r * 0.93, r * 0.12], [r * 0.55, r * 0.48], [0.005, r * 0.6]], (i) => (i === 1 ? shade(color, 0.5) : color), 9);
  }
}

function log(clay, { length, radius }) {
  const half = length / 2, line = [[-half, radius * 0.8, 0], [-half * 0.3, radius * 0.86, 0.05], [half * 0.4, radius * 0.8, -0.04], [half, radius * 0.74, 0.03]];
  clay.tube('wood', line, [radius, radius * 0.96, radius * 0.9, radius * 0.78], clay.tone(BARK, 'log'), 10);
  clay.pole('wood', [half * 0.2, radius, 0], [half * 0.45, radius * 2.5, radius * 0.8], radius * 0.2, BARK, 6, radius * 0.1);
  for (let i = 0; i < 9; i += 1) clay.blob('soft', [clay.between(`moss:${i}`, -half * 0.85, half * 0.7), radius * 1.55, clay.between(`moss-z:${i}`, -0.4, 0.4) * radius], [radius * 0.55, radius * 0.18, radius * 0.4], clay.tone(MOSS, `moss:${i}`, 0.25), { name: `moss:${i}`, sides: 7, rows: 4 });
}

function boat(clay, { length }) {
  const half = length / 2, wide = length * 0.17, deep = length * 0.13;
  const hull = (inner) => (u, v) => {
    const s = u * 2 - 1, belly = Math.sqrt(Math.max(0, 1 - Math.abs(s) ** 2.6)), a = (v - 0.5) * Math.PI, k = inner ? 0.88 : 1;
    return [s * half * (inner ? 0.96 : 1), deep * (1 + 0.35 * s ** 4) - Math.cos(a) * deep * 0.95 * k * (0.35 + 0.65 * belly) + 0.02, Math.sin(a) * wide * belly * k];
  };
  const strake = (_, v) => clay.tone(WOOD, `strake:${Math.floor(v * 8)}`, 0.18);
  clay.sheet('wood', (u, v) => hull(false)(u, v), 12, 8, strake);
  clay.sheet('wood', (u, v) => hull(true)(u, v), 12, 8, (u, v) => shade(strake(u, v), 0.62));
  for (const side of [0, 1]) clay.tube('wood', Array.from({ length: 13 }, (_, i) => hull(false)(i / 12, side)), 0.035, WOOD, 5);
  for (const x of [-0.42, 0.05, 0.5]) clay.box('wood', [x * half, deep * 0.78, 0], [0.2, 0.035, wide * 1.75 * Math.sqrt(1 - Math.abs(x) ** 2.6)], clay.tone(CUT, `seat:${x}`));
  clay.pole('wood', [-half * 0.5, deep * 1.12, wide * 0.5], [half * 0.45, deep * 1.0, -wide * 0.35], 0.022, CUT, 5);
}

function raft(clay, { width, length }) {
  const count = Math.max(4, Math.round(width / 0.26));
  for (let i = 0; i < count; i += 1) {
    const x = (i - (count - 1) / 2) * (width / count), half = (length / 2) * clay.between(`raft:${i}`, 0.92, 1.04);
    clay.pole('wood', [x, 0.12, -half], [x, 0.12, half], (width / count) * 0.5, clay.tone([1.35, 1.25, 1.1], `raft:${i}`), 7);
  }
  for (const z of [-0.32, 0.32]) clay.board('wood', [-width / 2, 0.27, z * length], [width / 2, 0.27, z * length], 0.13, 0.05, CUT);
  for (const z of [-0.36, -0.28, 0.28, 0.36]) clay.board('soft', [-width / 2, 0.275, z * length], [width / 2, 0.275, z * length], 0.03, 0.05, ROPE);
}

/** Turns about x, its foot in the water. */
function waterwheel(clay, { radius, width }) {
  const y = radius * 0.8, spokes = 10, at = (a, r, x) => [x, y + Math.sin(a) * r, Math.cos(a) * r];
  for (const x of [-width / 2, width / 2]) {
    for (const r of [radius, radius * 0.72]) for (let i = 0; i < spokes * 2; i += 1) {
      const [a, b] = [(i / spokes) * Math.PI, ((i + 1.04) / spokes) * Math.PI];
      const middle = (a + b) / 2;
      clay.board('wood', at(a, r, x), at(b, r, x), 0.17, 0.07, clay.tone(WOOD, `rim:${r}:${i}`), [0, Math.sin(middle), Math.cos(middle)].map((v, k) => (k === 0 ? 1 : v * 0.001)));
    }
    for (let i = 0; i < spokes; i += 1) clay.board('wood', at((i / spokes) * Math.PI * 2, 0.1, x), at((i / spokes) * Math.PI * 2, radius, x), 0.11, 0.06, clay.tone(WOOD, `spoke:${i}`), [1, 0, 0]);
  }
  for (let i = 0; i < spokes * 2; i += 1) {
    const a = (i / spokes) * Math.PI, [c, s] = [Math.cos(a), Math.sin(a)];
    clay.block('wood', at(a, radius * 0.92, 0), [width / 2, 0, 0], [0, s * radius * 0.13, c * radius * 0.13], [0, c * 0.022, -s * 0.022], clay.tone(CUT, `paddle:${i}`));
  }
  clay.pole('wood', [-width / 2 - 0.55, y, 0], [width / 2 + 0.55, y, 0], 0.11, BARK, 8);
}

/** Stakes in a ring with rods woven between them, or rails nailed to them. */
function pen(clay, { width, depth, height, weave, gap }) {
  const count = Math.max(8, Math.round((width + depth) * 0.95)), half = (gap / width);
  const at = (i) => { const a = half + ((Math.PI * 2 - half * 2) * i) / count; return [Math.sin(a) * width / 2, Math.cos(a) * depth / 2]; };
  const wattle = weave === 'wattle';
  for (let i = 0; i <= count; i += 1) {
    const [x, z] = at(i);
    clay.tube('wood', [[x, -0.1, z], [x + (clay.random(`stake:${i}`) - 0.5) * 0.09, height * clay.between(`stake-high:${i}`, 1, 1.28), z], [x, height * 1.36, z]], [0.058, 0.05, 0.008], clay.tone(BARK, `stake:${i}`, 0.2), 6);
    if (i === count) continue;
    const [nx, nz] = at(i + 1), rows = wattle ? Math.round(height / 0.13) : 3;
    for (let row = 0; row < rows; row += 1) {
      const y = wattle ? 0.1 + row * 0.13 : height * (0.28 + row * 0.3), side = wattle ? (((i + row) % 2) * 2 - 1) * 0.05 : 0.05, d = clay.between(`rod:${i}:${row}`, -0.03, 0.03);
      const middle = [(x + nx) / 2 * (1 + side / width), y + d, (z + nz) / 2 * (1 + side / depth)];
      if (wattle) clay.tube('wood', [[x, y, z], middle, [nx, y, nz]], 0.03, clay.tone(WOOD, `rod:${i}:${row}`, 0.25), 5);
      else clay.board('wood', [x, y, z], [nx, y + d, nz], 0.045, 0.11, clay.tone(WOOD, `rod:${i}:${row}`, 0.2));
    }
  }
}

const RAGS = [[0.3, 0.22, 0.13], [0.33, 0.13, 0.07], [0.42, 0.37, 0.27], [0.19, 0.2, 0.12]];
function clothesline(clay, item) {
  const [x, z] = [item.to[0] - item.at[0], item.to[1] - item.at[1]], all = Math.hypot(x, z), at = (s) => [x * s, item.height + item.rise * s - 0.22 * 4 * s * (1 - s), z * s];
  clay.tube('soft', Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.012, ROPE, 4);
  const count = Math.max(2, Math.round(all / 0.75)), [dx, dz] = [x / all, z / all];
  for (let i = 0; i < count; i += 1) {
    const s = (i + 0.5) / count, p = at(s), wide = clay.between(`rag:${i}`, 0.22, 0.46), long = clay.between(`rag-long:${i}`, 0.35, 0.72);
    clay.sheet('soft', (u, v) => { const k = (u - 0.5) * wide, wave = Math.sin(u * 7 + i) * 0.05 * v; return [p[0] + dx * k + dz * wave, p[1] - v * long * (0.86 + 0.14 * Math.sin(u * 9 + i * 2)), p[2] + dz * k - dx * wave]; }, 5, 3, clay.tone(RAGS[i % RAGS.length], `rag:${i}`));
  }
}

/** A crooked flue of old tin, with a cowl. It smokes. */
function stovepipe(clay, { height, radius }) {
  const lean = clay.between('lean', -0.14, 0.14), rust = [1.5, 0.95, 0.72], dark = [0.75, 0.72, 0.72];
  const line = [[0, -0.5, 0], [0, height * 0.42, 0], [lean, height * 0.62, 0.05], [lean * 1.5, height, 0.02]];
  clay.tube('iron', line, radius, (s) => (s < 0.4 ? rust : dark), 10);
  for (const [x, y, z] of [[0, height * 0.08, 0], line[1], line[2], [lean * 1.4, height * 0.88, 0.03]]) clay.lathe('iron', [x, y - 0.03, z], [[radius, 0], [radius * 1.22, 0], [radius * 1.22, 0.06], [radius, 0.06]], rust, 10);
  const [x, y, z] = line.at(-1);
  clay.lathe('iron', [x, y + 0.13, z], [[0.01, -0.02], [radius * 1.75, -0.02], [radius * 1.7, 0.02], [0.01, radius * 1.05]], dark, 10);
  for (let i = 0; i < 3; i += 1) { const a = i * 2.1; clay.pole('iron', [x + Math.sin(a) * radius, y - 0.03, z + Math.cos(a) * radius], [x + Math.sin(a) * radius, y + 0.13, z + Math.cos(a) * radius], 0.012, dark, 4); }
  clay.flue([x, y + 0.2, z]);
}

const PATH = { points: true };
export const BOGLAND = Object.freeze({
  water: { build: water, ...PATH, numbers: { width: [8, 0.5, 60], depth: [6, 0.5, 60], bank: [0, 0, 2] }, choices: { flow: ['pool', 'stream'] } },
  'lily-pads': { build: pads, numbers: { radius: [1.5, 0.3, 12], count: [14, 1, 160] } },
  reeds: { build: reeds, numbers: { radius: [0.5, 0.1, 6], count: [20, 1, 160], height: [1.1, 0.2, 3] } },
  mushrooms: { build: mushrooms, numbers: { radius: [0.5, 0.1, 6], count: [5, 1, 60] }, color: 'tint' },
  log: { build: log, numbers: { length: [2.6, 0.6, 9], radius: [0.24, 0.08, 1] } },
  boat: { build: boat, numbers: { length: [3, 1.4, 8] } },
  raft: { build: raft, numbers: { width: [1.6, 0.8, 5], length: [2.4, 1, 7] } },
  waterwheel: { build: waterwheel, numbers: { radius: [1.3, 0.5, 4], width: [0.6, 0.2, 2] } },
  pen: { build: pen, numbers: { width: [5, 1.5, 16], depth: [4, 1.5, 16], height: [0.8, 0.3, 2.4], gap: [0.6, 0, 3] }, choices: { weave: ['wattle', 'rails'] } },
  clothesline: { build: clothesline, numbers: { height: [2, 0.6, 10], rise: [0, -4, 4] } },
  stovepipe: { build: stovepipe, numbers: { height: [1.5, 0.5, 5], radius: [0.12, 0.05, 0.4] } },
});
