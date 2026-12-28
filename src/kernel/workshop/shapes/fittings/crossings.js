import { followLine } from './FittingClay.js';

/** Ways over water and up to a door: everything here is trodden on. */
const PLANK = [1.5, 1.45, 1.35], POST = [1.05, 1, 0.92], ROPE = [0.3, 0.23, 0.13];
const lineOf = ({ at, to, points }) => (points.length > 1 ? points.map(([x, z]) => [x - at[0], z - at[1]]) : [[0, 0], [to[0] - at[0], to[1] - at[1]]]);

function post(clay, x, z, from, to, name, thick = 0.09) {
  const lean = () => (clay.random(`${name}-lean`) - 0.5) * 0.08;
  clay.tube('wood', [[x + lean(), from, z - lean()], [x, to, z]], [thick * 1.12, thick], clay.tone(POST, name), 7);
}

/** Planks across a line, over two bearers. `height` tells how high it lies at each share of its run. */
function planks(clay, line, width, height, name) {
  const all = line.at(-1).run || 1;
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]], key = `${name}:${i}`;
    const [x, z, y] = [(a.x + b.x) / 2, (a.z + b.z) / 2, height((a.run + b.run) / 2 / all)];
    const step = (b.run - a.run) / 2 - 0.018, half = width / 2 + (clay.random(`${key}-long`) - 0.4) * 0.16;
    const askew = (clay.random(`${key}-askew`) - 0.5) * 0.09, tilt = (height(b.run / all) - height(a.run / all)) / (b.run - a.run || 1);
    const out = [-b.dz + b.dx * askew, 0, b.dx + b.dz * askew];
    clay.block('wood', [x, y - 0.03 + (clay.random(`${key}-lift`) - 0.5) * 0.025, z], out.map((v) => v * half), [0, 0.028, 0], [b.dx * step, tilt * step, b.dz * step], clay.tone(PLANK, key, 0.24));
  }
}

function bearers(clay, line, width, height) {
  const all = line.at(-1).run || 1, every = Math.max(1, Math.round(1.6 / (all / (line.length - 1))));
  for (const side of [-1, 1]) for (let i = 0; i < line.length - 1; i += every) {
    const [a, b] = [line[i], line[Math.min(line.length - 1, i + every)]];
    const at = (p) => [p.x - p.dz * side * width * 0.36, height(p.run / all) - 0.13, p.z + p.dx * side * width * 0.36];
    clay.board('wood', at(a), at(b), 0.09, 0.14, POST);
  }
}

function rails(clay, line, width, height, sides, name) {
  const all = line.at(-1).run || 1, every = Math.max(1, Math.round(1.1 / (all / (line.length - 1))));
  for (const side of sides) {
    const tops = [];
    for (let i = 0; i < line.length; i += every) {
      const p = line[Math.min(i, line.length - 1)], key = `${name}:${side}:${i}`;
      const [x, y, z] = [p.x - p.dz * side * width * 0.5, height(p.run / all), p.z + p.dx * side * width * 0.5];
      const top = [x + (clay.random(`${key}-x`) - 0.5) * 0.06, y + 0.92 + (clay.random(`${key}-y`) - 0.5) * 0.1, z];
      clay.pole('wood', [x, y - 0.12, z], top, 0.05, clay.tone(POST, key), 6);
      tops.push(top);
    }
    for (let i = 1; i < tops.length; i += 1) for (const drop of [0.05, 0.46]) {
      clay.pole('wood', [tops[i - 1][0], tops[i - 1][1] - drop, tops[i - 1][2]], [tops[i][0], tops[i][1] - drop, tops[i][2]], 0.036, clay.tone(PLANK, `${name}-rail:${side}:${i}:${drop}`), 5);
    }
  }
}

const RAILS = { none: [], left: [-1], right: [1], both: [-1, 1] };

function boardwalk(clay, item) {
  const { width, height, rise, under, rail } = item;
  const line = followLine(lineOf(item), 0.27);
  const at = (share) => height + rise * share + item.arch * Math.sin(share * Math.PI);
  planks(clay, line, width, at, 'walk');
  bearers(clay, line, width, at);
  rails(clay, line, width, at, RAILS[rail], 'rail');
  const pairs = Math.max(1, Math.round(line.at(-1).run / 2.6)), every = (line.length - 1) / pairs;
  for (let pair = 0; pair <= pairs; pair += 1) {
    const p = line[Math.round(pair * every)], y = at(p.run / line.at(-1).run);
    if (y < 0.12) continue;
    // Some piles stand on over the walk, for boats and lanterns.
    for (const side of [-1, 1]) {
      const over = rail === 'none' && clay.random(`pile-over:${pair}:${side}`) < 0.6 ? clay.between(`pile:${pair}:${side}`, 0.25, 0.75) : -0.04;
      post(clay, p.x - p.dz * side * (width / 2 + 0.03), p.z + p.dx * side * (width / 2 + 0.03), -under, y + over, `pile:${pair}:${side}`, 0.095);
    }
  }
}

/** A deck on tall posts, with braces between them and a rail on the sides that are named. */
function platform(clay, item) {
  const { width: w, depth: d, height: h, under } = item;
  const line = followLine([[-w / 2, 0], [w / 2, 0]], 0.25);
  planks(clay, line, d, () => h, 'deck');
  for (const z of [-0.42, 0, 0.42]) clay.board('wood', [-w / 2, h - 0.15, z * d], [w / 2, h - 0.15, z * d], 0.13, 0.18, POST);
  const columns = Math.max(1, Math.round(w / 3)), feet = [];
  for (let i = 0; i <= columns; i += 1) for (const side of [-1, 1]) feet.push([-w / 2 + 0.16 + ((w - 0.32) * i) / columns, side * (d / 2 - 0.16)]);
  feet.forEach(([x, z], i) => post(clay, x, z, -under, h - 0.2, `leg:${i}`, 0.13));
  if (h > 1.1) for (let i = 0; i < feet.length; i += 1) {
    for (const j of [i + 2, i % 2 ? -1 : i + 1]) {
      if (!feet[j]) continue;
      const [a, b] = [feet[i], feet[j]], high = h - 0.24, low = Math.max(0.3, high - Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.55));
      const from = clay.random(`brace:${i}:${j}`) < 0.5 ? [a, b] : [b, a];
      const share = 0.5;
      const middle = [from[0][0] + (from[1][0] - from[0][0]) * share, from[0][1] + (from[1][1] - from[0][1]) * share];
      clay.pole('wood', [from[0][0], low, from[0][1]], [middle[0], high, middle[1]], 0.06, clay.tone(POST, `brace:${i}:${j}`), 6);
      clay.pole('wood', [from[1][0], low, from[1][1]], [middle[0], high, middle[1]], 0.06, clay.tone(POST, `brace-b:${i}:${j}`), 6);
    }
  }
  const edges = { front: [[-w / 2, d / 2], [w / 2, d / 2]], back: [[-w / 2, -d / 2], [w / 2, -d / 2]], left: [[-w / 2, -d / 2], [-w / 2, d / 2]], right: [[w / 2, -d / 2], [w / 2, d / 2]] };
  for (const [side, edge] of Object.entries(edges)) {
    if (!item.sides.includes(side)) continue;
    // Where a ladder or a bridge arrives the rail is open.
    const gap = item.gaps.find((entry) => entry[0] === side);
    const [a, b] = edge, length = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (run) => [a[0] + ((b[0] - a[0]) * run) / length, a[1] + ((b[1] - a[1]) * run) / length];
    const runs = gap ? [[0, length / 2 + gap[1] - gap[2] / 2], [length / 2 + gap[1] + gap[2] / 2, length]] : [[0, length]];
    runs.forEach(([from, to], i) => { if (to - from > 0.3) rails(clay, followLine([at(from), at(to)], Math.min(1.1, to - from)), 0, () => h, [1], `rail-${side}:${i}`); });
  }
}

/** Planks on two ropes that hang through, with a rope for each hand. */
function ropeBridge(clay, item) {
  const { width, height, rise, sag } = item;
  const line = followLine(lineOf(item), 0.3), all = line.at(-1).run;
  const at = (share) => height + rise * share - sag * 4 * share * (1 - share);
  planks(clay, line, width, at, 'rope-walk');
  for (const side of [-1, 1]) {
    const place = (p, over) => [p.x - p.dz * side * width * 0.5, at(p.run / all) + over, p.z + p.dx * side * width * 0.5];
    const some = line.filter((_, i) => i % 3 === 0 || i === line.length - 1);
    for (const over of [-0.05, 0.85]) clay.tube('soft', some.map((p) => place(p, over)), 0.028, ROPE, 5);
    clay.tube('soft', some.map((p) => place(p, 0.42)), 0.017, ROPE, 4);
    for (const p of some) clay.tube('soft', [place(p, -0.05), place(p, 0.85)], 0.014, ROPE, 4);
    for (const p of [line[0], line.at(-1)]) clay.pole('wood', place(p, -0.35), place(p, 1.05), 0.075, POST, 7);
  }
}

/** Leans with its head against what stands at z = 0. */
function ladder(clay, { height, width }) {
  const run = height * 0.3, at = (x, share) => [x, height * share, run * (1 - share)];
  for (const side of [-1, 1]) clay.pole('wood', at(side * width / 2, -0.03), at(side * width / 2.15, 1.12), 0.045, clay.tone(POST, `side:${side}`), 6);
  const rungs = Math.max(2, Math.round(height / 0.3));
  for (let i = 1; i < rungs; i += 1) clay.board('wood', at(-width / 2 - 0.04, i / rungs), at(width / 2 + 0.04, i / rungs), 0.09, 0.035, clay.tone(PLANK, `rung:${i}`, 0.22));
}

/** Treads round a pole, climbing against the clock. It arrives `sweep` degrees from where it begins, at the front. */
function spiralStair(clay, { height, radius, sweep }) {
  const steps = Math.max(4, Math.round(height / 0.21)), round = (share) => (share * sweep * Math.PI) / 180;
  const at = (share, away, over = 0) => [Math.sin(round(share)) * away, height * share + over, Math.cos(round(share)) * away];
  const inner = radius * 0.42;
  const hands = [];
  for (let i = 1; i <= steps; i += 1) {
    const share = i / steps, middle = share - 0.5 / steps, half = (round(1 / steps) * radius) / 2 + 0.04;
    const way = [Math.sin(round(middle)), 0, Math.cos(round(middle))], along = [way[2], 0, -way[0]];
    const place = at(middle, (inner + radius) / 2);
    clay.block('wood', [place[0], height * share - 0.03, place[2]], way.map((v) => (v * (radius - inner)) / 2), [0, 0.03, 0], along.map((v) => v * half), clay.tone(PLANK, `tread:${i}`, 0.2));
    if (i % 3 === 1 || i === steps) {
      const [foot, hand] = [at(middle, radius - 0.04), at(middle, radius - 0.04, 0.95)];
      clay.pole('wood', [foot[0], -0.3, foot[2]], hand, 0.05, clay.tone(POST, `stair-post:${i}`), 6);
      hands.push(hand);
    }
  }
  clay.tube('wood', hands, 0.045, PLANK, 6);
  clay.tube('wood', Array.from({ length: steps + 1 }, (_, i) => at(i / steps, inner, -0.12)), 0.075, POST, 6);
}

const sides = (value) => value.split(' ').filter(Boolean);
export const CROSSINGS = Object.freeze({
  boardwalk: { build: boardwalk, numbers: { width: [1.5, 0.5, 5], height: [0.7, 0, 12], rise: [0, -8, 8], under: [0.3, 0, 3], arch: [0, 0, 2] }, choices: { rail: ['none', 'left', 'right', 'both'] } },
  platform: { build: platform, numbers: { width: [4, 1, 16], depth: [4, 1, 16], height: [2, 0.2, 14], under: [0.3, 0, 3] }, lists: { sides: (value) => (typeof value === 'string' ? sides(value) : value ?? []), gaps: (value) => value ?? [] } },
  'rope-bridge': { build: ropeBridge, numbers: { width: [1, 0.6, 2.4], height: [3, 0.4, 14], rise: [0, -6, 6], sag: [0.7, 0, 3] } },
  ladder: { build: ladder, numbers: { height: [2.4, 0.6, 10], width: [0.6, 0.4, 1.4] } },
  'spiral-stair': { build: spiralStair, numbers: { height: [3, 1, 10], radius: [1.5, 0.9, 3], sweep: [270, -540, 540] } },
});
