import { followLine, vector } from './FittingClay.js';

const LOG = [1.12, 1.02, 0.92], TIP = [2, 1.75, 1.4], IRON = [0.62, 0.62, 0.66], BONE = [0.62, 0.54, 0.4], RED = [0.27, 0.035, 0.025], PALE = [0.6, 0.54, 0.44];
const { shade } = vector;

/** A log that stands on end, cut to a point with a few blows. */
function stake(clay, [x, z], from, to, radius, name) {
  const point = radius * 2.3, color = clay.tone(LOG, name, 0.2), turn = clay.random(`${name}-turn`);
  const lean = [(clay.random(`${name}-x`) - 0.5) * 0.06, (clay.random(`${name}-z`) - 0.5) * 0.06];
  clay.tube('wood', [[x, from, z], [x + lean[0], to - point, z + lean[1]]], [radius * 1.04, radius * 0.97], (_, k) => shade(color, 0.9 + 0.1 * Math.sin((k + turn) * 9)), 8);
  clay.lathe('wood', [x + lean[0], to - point, z + lean[1]], [[radius * 0.97, 0], [radius * 0.12, point], [0.004, point * 1.04]], clay.tone(TIP, `${name}-tip`, 0.14), 6);
}

function band(clay, line, y, out) {
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1], line[i]], at = (p) => [p.x - p.dz * out, y, p.z + p.dx * out];
    clay.board('iron', at(a), at(b), 0.13, 0.03, IRON, [-(a.dz + b.dz) / 2 * Math.sign(out), 0, (a.dx + b.dx) / 2 * Math.sign(out)]);
  }
}

/** A wall of pointed logs with iron bands. Behind it, on the right of its line, runs a walk for the watch. */
function palisade(clay, item) {
  const { height: h, walk, thick } = item, closed = item.shape === 'ring';
  const line = followLine(item.points.map(([x, z]) => [x - item.at[0], z - item.at[1]]), thick * 1.86, true, closed);
  line.forEach((p, i) => stake(clay, [p.x, p.z], -0.2, h + clay.between(`high:${i}`, -0.14, 0.22), thick * clay.between(`thick:${i}`, 0.92, 1.08), `log:${i}`));
  const some = line.filter((_, i) => i % 3 === 0 || i === line.length - 1);
  for (const share of [0.3, 0.76]) band(clay, some, h * share, thick * 1.05);
  some.forEach((p, i) => { if (i % 2) for (const share of [0.3, 0.76]) clay.blob('iron', [p.x - p.dz * thick * 1.2, h * share, p.z + p.dx * thick * 1.2], [0.045, 0.045, 0.045], IRON, { sides: 6, rows: 4, dents: 0 }); });
  for (let i = 4; i < line.length - 2; i += 13) {
    const p = line[i], at = (out, y) => [p.x - p.dz * out, y, p.z + p.dx * out];
    clay.pole('wood', at(1.15, -0.1), at(thick, h * 0.62), 0.11, clay.tone(LOG, `prop:${i}`), 7);
  }
  if (walk <= 0) return;
  const deck = h - 1.15, step = followLine(line.map(({ x, z }) => [x, z]), 0.3), middle = -(thick + walk / 2);
  for (let i = 1; i < step.length; i += 1) {
    const [a, b] = [step[i - 1], step[i]], key = `plank:${i}`, [dx, dz] = [(a.dx + b.dx) / 2, (a.dz + b.dz) / 2];
    // On the inside of a bend there is less room than along the wall.
    const p = (q) => [q.x - q.dz * middle, q.z + q.dx * middle], [pa, pb] = [p(a), p(b)], gap = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / 2 - 0.012;
    clay.block('wood', [(pa[0] + pb[0]) / 2, deck + (clay.random(key) - 0.5) * 0.02, (pa[1] + pb[1]) / 2], [-dz * walk / 2, 0, dx * walk / 2], [0, 0.03, 0], [dx * gap, 0, dz * gap], clay.tone([1.45, 1.3, 1.15], key, 0.22));
  }
  for (let i = 0; i < step.length; i += 8) {
    const p = step[i], at = (out, y) => [p.x - p.dz * out, y, p.z + p.dx * out];
    clay.pole('wood', at(-(thick + walk - 0.14), -0.2), at(-(thick + walk - 0.14), deck - 0.05), 0.1, clay.tone(LOG, `post:${i}`), 7);
    clay.pole('wood', at(-(thick + walk - 0.1), deck - 0.13), at(0, deck - 0.13), 0.08, LOG, 6);
    clay.pole('wood', at(-(thick + walk - 0.14), deck - 1), at(-thick, deck - 0.2), 0.06, LOG, 6);
  }
}

/** Four corners of pointed logs, banded, with a floor behind the points. Open below at the front and back when it has a `door`. */
function logTower(clay, { width: w, height: h, door }) {
  const half = w / 2, thick = 0.16;
  const corners = [[-half, half], [half, half], [half, -half], [-half, -half], [-half, half]];
  for (let side = 0; side < 4; side += 1) {
    const [a, b] = [corners[side], corners[side + 1]], count = Math.round(w / (thick * 1.9)), open = side % 2 === 0 && door > 0;
    for (let i = 0; i < count; i += 1) {
      const s = i / count, x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s, key = `log:${side}:${i}`;
      const passage = open && Math.abs(x) < door / 2;
      stake(clay, [x, z], passage ? 2.3 : -0.2, h + (i === 0 ? 0.35 : clay.between(key, -0.12, 0.12)), i === 0 ? thick * 1.35 : thick, key);
    }
    const [dx, dz] = [(b[0] - a[0]) / w, (b[1] - a[1]) / w], out = [-dz, dx];
    for (const share of [0.42, 0.84]) {
      if (open && h * share < 2.3) continue;
      const over = thick + 0.03, at = (p, k) => [p[0] + out[0] * over + dx * k * over, h * share, p[1] + out[1] * over + dz * k * over];
      clay.board('iron', at(a, -1), at(b, 1), 0.15, 0.03, IRON, [out[0], 0, out[1]]);
    }
  }
  const floor = h - 1.15;
  clay.box('wood', [0, floor, 0], [w - 0.1, 0.1, w - 0.1], LOG);
  for (let i = 0; i < Math.round(w / 0.3); i += 1) clay.box('wood', [-half + 0.15 + i * 0.3, floor + 0.07, 0], [0.27, 0.05, w - 0.15], clay.tone([1.4, 1.25, 1.1], `floor:${i}`, 0.2));
}

/** A horn or tusk: grows from its foot, first out and then in over the way. */
function horn(clay, foot, reach, height, radius, name, color = BONE) {
  const at = (s) => [foot[0] + reach * Math.sin(s * Math.PI * 0.72) * (1 - 0.25 * s), foot[1] + height * s, foot[2]];
  const line = Array.from({ length: 9 }, (_, i) => at(i / 8));
  clay.tube('soft', line, line.map((_, i) => radius * (1 - (i / 8) ** 1.5 * 0.94)), (s) => shade(clay.tone(color, name, 0.08), s < 0.22 ? 0.55 : s < 0.35 ? 0.78 : 1), 9);
}

/** Two great tusks on either side of a way, bound to it with iron. */
function tusks(clay, { width: w, height: h }) {
  for (const side of [-1, 1]) {
    horn(clay, [side * w / 2, -0.1, 0], side * w * 0.12, h, h * 0.085, `tusk:${side}`);
    for (const y of [0.12, 0.26]) clay.lathe('iron', [side * (w / 2 + w * 0.12 * Math.sin(y * Math.PI * 0.72)), h * y, 0], [[h * 0.09, 0], [h * 0.1, 0.02], [h * 0.1, 0.13], [h * 0.09, 0.15]], IRON, 10);
  }
}

/** Two leaves of logs that stand shut, or ajar by so many degrees. */
function gate(clay, { width: w, height: h, ajar }) {
  const a = (ajar * Math.PI) / 180, leaf = w / 2;
  for (const side of [-1, 1]) {
    const at = (s, y, z = 0) => [side * (leaf - s * leaf * Math.cos(a)) - side * z * Math.sin(a), y, -s * leaf * Math.sin(a) + z * Math.cos(a)];
    const count = Math.round(leaf / 0.27);
    for (let i = 0; i < count; i += 1) {
      const [x, , z] = at((i + 0.5) / count, 0), key = `leaf:${side}:${i}`;
      stake(clay, [x, z], 0.06, h - 0.25 * Math.cos(((i + 0.5) / count) * 1.4) + clay.between(key, -0.08, 0.08), (leaf / count) * 0.52, key);
    }
    for (const y of [0.24, 0.7]) clay.board('iron', at(0, h * y, 0.17), at(1, h * y, 0.17), 0.16, 0.03, IRON, [Math.sin(a) * -side, 0, Math.cos(a)]);
    for (let i = 0; i < 4; i += 1) for (const y of [0.24, 0.7]) clay.lathe('iron', at((i + 0.5) / 4, h * y - 0.03, 0.18), [[0.05, 0], [0.05, 0.05], [0.005, 0.09]], IRON, 5);
  }
}

/** A cloth on a bar, with the mark of the clan: two axes over a tusked face. It hangs before a wall, looking to the front. */
function banner(clay, { width: w, height: h, tint }) {
  const color = tint ?? RED, wave = (u, v) => 0.035 * Math.sin(u * 5 + v * 4) * v + 0.02;
  clay.pole('wood', [-w * 0.62, 0, 0.02], [w * 0.62, 0, 0.02], 0.035, LOG, 6);
  const at = (u, v) => [(u - 0.5) * w * (1 - v * 0.06), -v * h * (1 - 0.17 * Math.abs(Math.sin(u * Math.PI * 2 + 1.2)) * (v > 0.8 ? 1 : 0)), wave(u, v)];
  clay.sheet('soft', at, 10, 10, (u, v) => clay.tone(u < 0.08 || u > 0.92 ? shade(color, 0.5) : color, `cloth:${Math.floor(v * 10)}`, 0.09));
  const mark = (points) => { for (let i = 1; i < points.length - 1; i += 1) clay.triangle('soft', ...[points[0], points[i], points[i + 1]].map(([x, y]) => { const [u, v] = [0.5 + x, 0.42 - y * 0.5]; const p = at(u, v); return [p[0], p[1], p[2] + 0.014]; }), PALE); };
  mark([[-0.02, 0.3], [0.02, 0.3], [0.025, -0.42], [-0.025, -0.42]]);
  for (const s of [-1, 1]) mark([[0.02 * s, 0.12], [0.16 * s, 0.2], [0.32 * s, 0.34], [0.36 * s, 0.05], [0.3 * s, -0.22], [0.15 * s, -0.04], [0.02 * s, 0]].slice(0, 7));
}

/** The skull of a horned beast, looking to the front. */
function skull(clay, { horns }, [x, y, z] = [0, 0, 0], k = 1) {
  const p = (a, b, c) => [x + a * k, y + b * k, z + c * k];
  clay.blob('soft', p(0, 0.12, 0), [0.17 * k, 0.16 * k, 0.13 * k], BONE, { name: 'brow', dents: 0.05 });
  clay.tube('soft', [p(0, 0.08, 0.05), p(0, -0.14, 0.1), p(0, -0.34, 0.1)], [0.14 * k, 0.1 * k, 0.07 * k], shade(BONE, 0.95), 8);
  for (const s of [-1, 1]) {
    clay.blob('soft', p(s * 0.085, 0.07, 0.115), [0.045 * k, 0.05 * k, 0.03 * k], [0.025, 0.02, 0.015], { name: `eye:${s}`, sides: 7, rows: 4, dents: 0 });
    clay.blob('soft', p(s * 0.028, -0.28, 0.17), [0.016 * k, 0.04 * k, 0.012 * k], [0.03, 0.02, 0.015], { name: `nose:${s}`, sides: 5, rows: 4, dents: 0 });
    if (horns > 0) {
      const line = [0, 0.25, 0.5, 0.75, 1].map((t) => p(s * (0.13 + horns * 0.75 * Math.sin(t * 1.5)), 0.17 + horns * (0.62 * t * t - 0.08 * Math.sin(t * 3)), -0.02));
      clay.tube('soft', line, [0.055, 0.05, 0.04, 0.026, 0.006].map((r) => r * k), (t) => shade([0.36, 0.28, 0.18], 1.25 - t * 0.7), 7);
    }
  }
}

function skullPost(clay, { height: h, horns }) {
  clay.tube('wood', [[0, -0.2, 0], [0.06, h * 0.5, 0], [0, h, 0]], [0.08, 0.065, 0.055], clay.tone(LOG, 'post'), 7);
  clay.pole('wood', [-0.42, h * 0.8, 0], [0.42, h * 0.84, 0.03], 0.035, LOG, 6);
  skull(clay, { horns }, [0, h + 0.05, 0.03], 1);
  for (const [i, x] of [-0.36, 0.34].entries()) {
    clay.tube('soft', [[x, h * 0.82, 0.02], [x, h * 0.72 - i * 0.08, 0.02]], 0.01, [0.3, 0.23, 0.13], 4);
    clay.tube('soft', [0, 1, 2].map((n) => [x + Math.sin(n) * 0.03, h * 0.72 - i * 0.08 - n * 0.09, 0.02]), [0.03, 0.018, 0.028], BONE, 6);
  }
}

/** Sharpened poles that lean out over a log. */
function spikes(clay, { length }) {
  const half = length / 2, count = Math.max(3, Math.round(length / 0.32));
  clay.pole('wood', [-half, 0.42, -0.1], [half, 0.46, -0.1], 0.09, LOG, 7);
  for (let i = 0; i < count; i += 1) {
    const x = -half + (length * (i + 0.5)) / count, k = clay.between(`spike:${i}`, 0.88, 1.12);
    clay.tube('wood', [[x, 0, -0.75], [x, 0.82 * k, 0.42 * k], [x, 1.06 * k, 0.72 * k]], [0.07, 0.06, 0.006], (s) => (s > 0.6 ? TIP : clay.tone(LOG, `spike:${i}`)), 6);
  }
  for (const x of [-half * 0.7, half * 0.7]) clay.pole('wood', [x, 0, 0.5], [x, 0.6, -0.16], 0.06, LOG, 6);
}

function shield(clay, { radius: r, tint }) {
  const color = tint ?? RED, form = (a, d) => [Math.sin(a) * d, Math.cos(a) * d, 0.09 - (d / r) ** 2 * 0.07], n = 18;
  for (let i = 0; i < n; i += 1) {
    const [a, b] = [((i + 1) / n) * Math.PI * 2, (i / n) * Math.PI * 2], tone = i % 6 < 3 ? color : [0.12, 0.09, 0.07];
    clay.quad('soft', form(a, 0.02), form(b, 0.02), form(b, r * 0.94), form(a, r * 0.94), tone);
    clay.quad('iron', form(a, r * 0.9), form(b, r * 0.9), form(b, r), form(a, r), IRON);
  }
  clay.blob('iron', [0, 0, 0.09], [r * 0.2, r * 0.2, r * 0.14], IRON, { sides: 9, rows: 5, dents: 0 });
}

/** A round lookout: posts under a pointed roof of planks, with horns on its rim. It stands on whatever is under it. */
function lookout(clay, { radius: r, height: h, rail }) {
  const posts = 8, at = (i, d, y) => [Math.sin((i / posts) * Math.PI * 2) * d, y, Math.cos((i / posts) * Math.PI * 2) * d];
  for (let i = 0; i < posts; i += 1) {
    clay.pole('wood', at(i, r, -0.1), at(i, r * 0.94, h), 0.095, clay.tone(LOG, `post:${i}`), 7);
    clay.pole('wood', at(i, r * 0.96, h - 0.06), at(i + 1, r * 0.96, h - 0.06), 0.075, LOG, 6);
    if (rail > 0 && i !== 0) for (const y of [0.45, 0.92]) clay.pole('wood', at(i, r, y * rail), at(i + 1, r, y * rail), 0.05, clay.tone(LOG, `rail:${i}:${y}`), 6);
  }
  const rim = r * 1.42, peak = h + r * 1.05, count = 26;
  for (const [row, [from, to]] of [[0, [1, 0.52]], [1, [0.6, 0.06]]]) for (let i = 0; i < count; i += 1) {
    const a = ((i + row * 0.5) / count) * Math.PI * 2, half = Math.PI / count, key = `shake:${row}:${i}`, low = from + (clay.random(key) - 0.5) * 0.07;
    const p = (s, d, up) => { const y = peak - (peak - h + 0.16) * s + 0.07 * Math.sin(s * Math.PI) * -1.6 + up; return [Math.sin(a + d * half * 0.93) * rim * s, y, Math.cos(a + d * half * 0.93) * rim * s]; };
    const over = 0.05 + row * 0.05 + clay.random(`${key}-up`) * 0.025, tint = clay.tone([1.3, 1.12, 0.95], key, 0.26);
    const [tl, tr, bl, br] = [p(to, -1, over), p(to, 1, over), p(low, -1, over), p(low, 1, over)], under = (q) => [q[0], q[1] - 0.045, q[2]];
    clay.quad('wood', tl, bl, br, tr, tint); clay.quad('wood', under(tr), under(br), under(bl), under(tl), shade(tint, 0.6)); clay.quad('wood', bl, under(bl), under(br), br, shade(tint, 0.8));
    clay.quad('wood', under(bl), bl, tl, under(tl), shade(tint, 0.75)); clay.quad('wood', br, under(br), under(tr), tr, shade(tint, 0.75));
  }
  clay.lathe('wood', [0, peak - 0.18, 0], [[0.2, 0], [0.14, 0.2], [0.05, 0.62], [0.004, 0.75]], LOG, 8);
  for (let i = 0; i < 6; i += 1) {
    const a = ((i + 0.5) / 6) * Math.PI * 2, d = (s) => rim * (0.92 + 0.3 * s), y = (s) => h - 0.06 + 0.5 * s * s;
    clay.tube('soft', [0, 0.35, 0.7, 1].map((s) => [Math.sin(a) * d(s), y(s), Math.cos(a) * d(s)]), [0.07, 0.058, 0.038, 0.006], (s) => shade(BONE, 0.75 + s * 0.3), 7);
  }
}

export const WARCRAFT = Object.freeze({
  palisade: { build: palisade, points: true, numbers: { height: [3.4, 1, 8], walk: [1.2, 0, 3], thick: [0.17, 0.08, 0.35] }, choices: { shape: ['line', 'ring'] } },
  'log-tower': { build: logTower, numbers: { width: [2.8, 1.5, 7], height: [5, 2.5, 12], door: [0, 0, 3] } },
  tusks: { build: tusks, numbers: { width: [4, 1, 12], height: [4.4, 1, 10] } },
  gate: { build: gate, numbers: { width: [3.4, 1.4, 8], height: [3.2, 1.5, 7], ajar: [0, 0, 100] } },
  banner: { build: banner, numbers: { width: [0.9, 0.3, 3], height: [1.9, 0.5, 6] }, color: 'tint' },
  skull: { build: skull, numbers: { horns: [0.6, 0, 1.6] } },
  'skull-post': { build: skullPost, numbers: { height: [1.9, 0.6, 4], horns: [0.45, 0, 1.6] } },
  spikes: { build: spikes, numbers: { length: [2.4, 0.8, 10] } },
  shield: { build: shield, numbers: { radius: [0.36, 0.15, 1.2] }, color: 'tint' },
  lookout: { build: lookout, numbers: { radius: [1.5, 0.8, 4], height: [2.2, 1.4, 5], rail: [1, 0, 1.4] } },
});
