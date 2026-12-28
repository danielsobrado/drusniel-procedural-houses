import { vector } from './FittingClay.js';

const WOOD = [1.15, 1.08, 1], CUT = [1.95, 1.75, 1.45], DARK = [0.72, 0.7, 0.68], IRON = [0.7, 0.7, 0.74], ROPE = [0.3, 0.23, 0.13];
const HIDE = [0.34, 0.235, 0.14], EMBER = [1, 0.62, 0.3], STONE = [1, 1, 0.96];
const { shade } = vector;
const ringed = (count, form) => Array.from({ length: count }, (_, i) => form((i / count) * Math.PI * 2, i));

/** Logs that lean together in a ring of stones. It burns. */
function campfire(clay, { radius }) {
  ringed(Math.round(radius * 13), (a, i) => {
    const r = clay.between(`stone:${i}`, 0.13, 0.2) * Math.min(1.4, radius + 0.35);
    clay.blob('stone', [Math.sin(a) * radius, r * 0.5, Math.cos(a) * radius], [r * 1.15, r * 0.85, r], clay.tone(STONE, `stone:${i}`), { name: `stone:${i}`, dents: 0.14, sides: 7, rows: 5, turn: a });
  });
  clay.lathe('stone', [0, 0, 0], [[radius * 0.9, 0.03], [radius * 0.4, 0.09], [0.01, 0.1]], [0.16, 0.15, 0.15], 12);
  ringed(7, (a, i) => clay.pole('wood', [Math.sin(a) * radius * 0.7, 0.06, Math.cos(a) * radius * 0.7], [Math.sin(a + 2.6) * radius * 0.12, radius * clay.between(`log:${i}`, 0.7, 1), Math.cos(a + 2.6) * radius * 0.12], radius * 0.1, clay.tone(DARK, `log:${i}`, 0.25), 6, radius * 0.07));
  ringed(6, (a, i) => clay.blob('glow', [Math.sin(a) * radius * 0.35, 0.1, Math.cos(a) * radius * 0.35], [0.1 * radius + 0.04, 0.06, 0.08 * radius + 0.03], EMBER, { name: `ember:${i}`, sides: 6, rows: 4 }));
  clay.burns([0, radius * 0.5, 0], radius * 1.9, { smoke: 0.5 });
}

/** A pot over its own fire; `brew` is the colour of what boils in it. */
function cauldron(clay, { radius, fire, brew }) {
  const high = fire === 'yes' ? 0.28 : 0.1, r = radius;
  clay.lathe('iron', [0, high, 0], [[0.01, 0], [r * 0.6, r * 0.1], [r * 0.98, r * 0.55], [r, r * 0.85], [r * 0.82, r * 1.25], [r * 0.95, r * 1.36], [r * 0.95, r * 1.42], [r * 0.78, r * 1.38], [r * 0.78, r * 1.2]], IRON, 18);
  clay.lathe('soft', [0, high + r * 1.24, 0], [[r * 0.8, 0], [0.005, 0.015]], brew ?? [0.1, 0.07, 0.03], 16);
  if (brew) ringed(7, (a, i) => { const s = clay.between(`bubble:${i}`, 0.03, 0.09) * r * 2, d = clay.between(`bubble-far:${i}`, 0.1, 0.6) * r; clay.blob('soft', [Math.sin(a) * d, high + r * 1.25, Math.cos(a) * d], [s, s * 0.7, s], shade(brew, 1.5), { name: `bubble:${i}`, sides: 6, rows: 4, dents: 0 }); });
  ringed(3, (a) => clay.pole('iron', [Math.sin(a) * r * 0.62, high + r * 0.2, Math.cos(a) * r * 0.62], [Math.sin(a) * r * 0.86, 0, Math.cos(a) * r * 0.86], 0.045, IRON, 6));
  for (const side of [-1, 1]) clay.tube('iron', [0, 1, 2, 3, 4].map((i) => [side * (r * 0.95 + Math.sin((i / 4) * Math.PI) * 0.09), high + r * (0.95 + 0.07 * Math.cos((i / 4) * Math.PI) * 2), (i / 4 - 0.5) * 0.001]), 0.022, IRON, 5);
  if (fire !== 'yes') return;
  ringed(6, (a, i) => clay.pole('wood', [Math.sin(a) * r * 1.35, 0.05, Math.cos(a) * r * 1.35], [Math.sin(a) * r * 0.2, 0.12, Math.cos(a) * r * 0.2], 0.05, clay.tone(DARK, `log:${i}`), 6));
  ringed(8, (a, i) => clay.blob('glow', [Math.sin(a) * r * 0.75, 0.08, Math.cos(a) * r * 0.75], [0.09, 0.05, 0.07], EMBER, { name: `ember:${i}`, sides: 6, rows: 4 }));
  clay.burns([0, 0.2, r * 0.5], r * 1.3, { smoke: 0 });
  clay.smokes([0, high + r * 1.7, 0], 0.45);
}

function bench(clay, { length }) {
  const half = length / 2;
  clay.tube('wood', [[-half, 0.33, 0], [half, 0.33, 0]], 0.17, clay.tone(WOOD, 'log'), 9);
  clay.board('wood', [-half * 0.99, 0.475, 0], [half * 0.99, 0.475, 0], 0.24, 0.05, CUT);
  for (const x of [-0.62, 0.62]) clay.pole('wood', [x * half, 0.14, -0.26], [x * half, 0.14, 0.26], 0.14, DARK, 7);
}

/** A hide or a cloth over four poles, higher at the back. */
function awning(clay, { width: w, depth: d, height: h, tint }) {
  const color = tint ?? HIDE, top = (u, v) => [(u - 0.5) * w * (1 + 0.1 * Math.sin(v * Math.PI)), h * (1.12 - 0.2 * v) - 0.22 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) + 0.04 * Math.sin(u * 11 + v * 5), (v - 0.5) * d];
  clay.sheet('soft', top, 9, 7, (u, v) => clay.tone(color, `patch:${Math.floor(u * 4)}:${Math.floor(v * 3)}`, 0.12));
  // The front edge hangs, torn by years of wind.
  clay.sheet('soft', (u, v) => { const [x, y, z] = top(u, 1); return [x, y - v * (0.16 + 0.12 * clay.random(`tear:${Math.round(u * 12)}`)), z + v * 0.03]; }, 12, 1, shade(color, 0.8));
  for (const u of [0, 1]) for (const v of [0, 1]) {
    const [x, y, z] = top(u, v);
    clay.pole('wood', [x * 1.03, -0.1, z * 1.03], [x, y + 0.16, z], 0.055, clay.tone(WOOD, `pole:${u}:${v}`), 6);
  }
  for (const v of [0, 1]) clay.tube('wood', [top(0, v), top(1, v)].map(([x, y, z]) => [x, y + 0.02, z]), 0.035, WOOD, 5);
}

function rack(clay, { width }) {
  const half = width / 2;
  for (const x of [-half, half]) { clay.pole('wood', [x, 0, 0.22], [x, 1.25, -0.03], 0.05, WOOD, 6); clay.pole('wood', [x, 0, -0.32], [x, 1.2, 0], 0.045, WOOD, 6); }
  for (const [y, z] of [[1.08, 0], [0.42, 0.17]]) clay.board('wood', [-half - 0.12, y, z], [half + 0.12, y, z], 0.08, 0.1, WOOD);
  const count = Math.max(2, Math.floor(width / 0.27));
  for (let i = 0; i < count; i += 1) {
    const x = -half + (width * (i + 0.5)) / count, long = clay.between(`arm:${i}`, 1.45, 1.95), at = (s) => [x, 0.05 + long * s, 0.36 - s * long * 0.23];
    clay.pole('wood', at(0), at(1), 0.024, clay.tone(CUT, `arm:${i}`), 6);
    if (i % 3 === 0) clay.lathe('iron', at(1), [[0.03, -0.02], [0.05, 0.05], [0.004, 0.3]], IRON, 4);
    else for (const side of i % 3 === 1 ? [1] : [-1, 1]) axeBlade(clay, at(0.88), side, 0.2);
  }
}

function axeBlade(clay, [x, y, z], side, size) {
  const outline = [[0.02, 0.35], [0.5, 0.5], [0.95, 0.85], [1.05, 0], [0.95, -0.85], [0.5, -0.45], [0.02, -0.3]];
  for (const face of [-1, 1]) for (let i = 0; i < outline.length - 1; i += 1) {
    const p = ([u, v]) => [x + side * u * size, y + v * size, z + face * 0.018 * (1.1 - u)], trio = [[x, y, z + face * 0.02], p(outline[i]), p(outline[i + 1])];
    clay.triangle('iron', ...(face * side > 0 ? trio.reverse() : trio), IRON);
  }
}

/** A straw butt with rings painted on it, looking to the front. */
function target(clay, { radius: r }) {
  const y = r + 0.62, circles = [[1, [0.5, 0.42, 0.26]], [0.78, [0.36, 0.05, 0.03]], [0.54, [0.62, 0.57, 0.46]], [0.3, [0.36, 0.05, 0.03]]];
  const at = (a, radius, z) => [Math.sin(a) * radius, y + Math.cos(a) * radius, z];
  circles.forEach(([share, color], i) => ringed(18, (a) => clay.triangle('soft', [0, y, 0.1 + i * 0.008], at(a + 0.35, r * share, 0.1 + i * 0.008), at(a, r * share, 0.1 + i * 0.008), color)));
  ringed(18, (a) => clay.quad('soft', at(a, r, 0.1), at(a + 0.35, r, 0.1), at(a + 0.35, r, -0.08), at(a, r, -0.08), [0.33, 0.25, 0.12]));
  clay.lathe('wood', [0, y - r, -0.09], [[0.001, 0], [0.001, 0.001]], WOOD, 3);
  for (const x of [-1, 1]) clay.pole('wood', [x * r * 0.9, 0, 0.12], [x * 0.1, y + r * 1.15, -0.12], 0.045, WOOD, 6);
  clay.pole('wood', [0, 0, -0.75], [0, y + r * 1.1, -0.13], 0.045, WOOD, 6);
  for (const [i, spot] of [[0, [0.12, 0.2]], [1, [-0.3, -0.12]]]) clay.pole('wood', [spot[0] * r, y + spot[1] * r, 0.08], [spot[0] * r + 0.04, y + spot[1] * r + 0.1 + i * 0.05, 0.62], 0.012, CUT, 4);
}

function dummy(clay, { height: h }) {
  const straw = [0.46, 0.34, 0.15];
  clay.pole('wood', [0, 0, 0], [0, h, 0], 0.045, WOOD, 6);
  clay.pole('wood', [-0.55, h * 0.72, 0], [0.55, h * 0.75, 0.03], 0.038, WOOD, 6);
  clay.blob('soft', [0, h * 0.62, 0], [0.24, h * 0.17, 0.2], straw, { name: 'body', dents: 0.1 });
  clay.blob('soft', [0, h * 0.93, 0], [0.15, 0.17, 0.15], clay.tone([0.42, 0.33, 0.2], 'head'), { name: 'head' });
  for (const x of [-0.36, 0.36]) clay.blob('soft', [x, h * 0.735, 0], [0.16, 0.07, 0.07], straw, { name: `arm:${x}` });
  for (const y of [0.52, 0.72]) clay.lathe('soft', [0, h * y, 0], [[0.23, -0.02], [0.25, 0], [0.23, 0.02]], ROPE, 10);
}

function barrel(clay, x, z, r, h, name) {
  const wood = clay.tone(WOOD, name), bulge = (s) => r * (0.84 + 0.16 * Math.sin(s * Math.PI));
  clay.lathe('wood', [x, 0, z], [0, 0.2, 0.5, 0.8, 1].map((s) => [bulge(s), s * h]).concat([[bulge(1) * 0.88, h], [bulge(1) * 0.86, h * 0.95], [0.01, h * 0.95]]), (i, k) => clay.tone(i > 5 ? shade(wood, 1.3) : wood, `${name}:${i > 5 ? 'lid' : k}`, 0.12), 12);
  for (const s of [0.1, 0.32, 0.68, 0.9]) clay.lathe('iron', [x, h * s - 0.02, z], [[bulge(s), 0], [bulge(s) + 0.012, 0], [bulge(s) + 0.012, 0.045], [bulge(s), 0.045]], IRON, 12);
}

function crate(clay, x, y, z, s, turn, name) {
  const c = clay.tone(WOOD, name), at = (u, v, w) => [x + u * Math.cos(turn) - w * Math.sin(turn), y + v, z + u * Math.sin(turn) + w * Math.cos(turn)];
  clay.box('wood', [x, y + s / 2, z], [s * 0.94, s * 0.94, s * 0.94], shade(c, 0.8), turn);
  for (const u of [-1, 1]) for (const w of [-1, 1]) clay.board('wood', at(u * s * 0.45, 0, w * s * 0.45), at(u * s * 0.45, s, w * s * 0.45), s * 0.14, s * 0.14, c, [Math.cos(turn), 0, Math.sin(turn)]);
  for (const v of [0.07, 0.93]) for (const e of [-1, 1]) {
    clay.board('wood', at(-s / 2, v * s, e * s * 0.47), at(s / 2, v * s, e * s * 0.47), s * 0.07, s * 0.14, c);
    clay.board('wood', at(e * s * 0.47, v * s, -s / 2), at(e * s * 0.47, v * s, s / 2), s * 0.07, s * 0.14, c);
  }
}

/** Barrels and crates that stand together. */
function stores(clay, { count, radius, kind }) {
  clay.strewn('store', count, radius, 0.62).forEach(({ x, z, turn, key }, i) => {
    if (kind === 'barrels' || (kind === 'mixed' && i % 2 === 0)) barrel(clay, x, z, clay.between(`${key}:r`, 0.26, 0.33), clay.between(`${key}:h`, 0.7, 0.88), key);
    else {
      const s = clay.between(`${key}:s`, 0.42, 0.62);
      crate(clay, x, 0, z, s, turn, key);
      if (clay.random(`${key}:two`) < 0.35) crate(clay, x, s, z, s * 0.7, turn + 0.4, `${key}:top`);
    }
  });
}

/** A crooked post with a lantern on its arm. `light` is the colour it burns in. */
function lantern(clay, { height: h, light, reach }) {
  const color = light ?? [1, 0.8, 0.5], cold = Boolean(light) && light[1] > light[0];
  if (reach > 0) {
    clay.tube('wood', [[0, -0.2, 0], [0.05, h * 0.5, 0.02], [0, h, 0]], [0.085, 0.07, 0.06], clay.tone(WOOD, 'post'), 7);
    clay.tube('wood', [[-0.16, h - 0.1, 0], [reach * 0.5, h - 0.02, 0], [reach + 0.1, h - 0.1, 0]], [0.055, 0.05, 0.035], clay.tone(WOOD, 'arm'), 6);
    clay.pole('wood', [0.02, h - 0.55, 0], [reach * 0.55, h - 0.06, 0], 0.03, WOOD, 5);
  }
  const top = reach > 0 ? h - 0.28 : 0, x = reach > 0 ? reach : 0, s = 0.12;
  clay.pole('iron', [x, top, 0], [x, top + 0.2, 0], 0.01, IRON, 4);
  clay.lathe('iron', [x, top - 0.13, 0], [[s * 1.35, 0], [s * 1.3, 0.03], [0.02, 0.14]], IRON, 6);
  clay.lathe('glow', [x, top - 0.42, 0], [[0.01, 0], [s * 0.72, 0.02], [s * 0.86, 0.15], [s * 0.72, 0.28], [0.01, 0.29]], cold ? shade(light, 0.9) : [1.2, 1, 0.8], 6);
  clay.lathe('iron', [x, top - 0.46, 0], [[0.02, -0.03], [s, 0], [s, 0.04], [0.02, 0.045]], IRON, 6);
  ringed(6, (a) => clay.pole('iron', [x + Math.sin(a) * s, top - 0.44, Math.cos(a) * s], [x + Math.sin(a) * s * 1.1, top - 0.11, Math.cos(a) * s * 1.1], 0.009, IRON, 4));
  clay.burns([x, top - 0.28, 0], 0.62, { open: false, color: cold ? light : null });
}

/** Hearth, hood and chimney, with an anvil before them. */
function forge(clay, { width: w }) {
  const stone = (key) => clay.tone(STONE, key, 0.14);
  const rubble = (low, high, half, deep, name) => {
    for (let y = low, row = 0; y < high - 0.05; y += 0.24, row += 1) for (const [side, length] of [['z', half * 2], ['x', deep * 2]]) for (const face of [-1, 1]) {
      const count = Math.max(2, Math.round(length / 0.4));
      for (let i = 0; i < count; i += 1) {
        const along = -length / 2 + (length * (i + 0.5)) / count, key = `${name}:${row}:${side}:${face}:${i}`, size = [(length / count) * 0.96, 0.22, 0.2];
        const p = side === 'z' ? [along, y + 0.12, face * deep] : [face * half, y + 0.12, along];
        clay.box('stone', p, side === 'z' ? size : [size[2], size[1], size[0]], stone(key), (clay.random(key) - 0.5) * 0.07);
      }
    }
  };
  rubble(0, 0.8, w / 2, 0.55, 'hearth');
  clay.box('stone', [0, 0.72, 0], [w * 0.92, 0.1, 1], [0.25, 0.24, 0.24]);
  rubble(0.8, 1.9, w / 2, 0.3, 'back');
  rubble(1.9, 3.5, w / 4, 0.28, 'flue');
  clay.strewn('coal', 14, w * 0.32, 0.1).forEach(({ x, z, key }, i) => clay.blob(i % 3 ? 'glow' : 'stone', [x, 0.8, z * 0.5 + 0.38], [0.09, 0.07, 0.08], i % 3 ? EMBER : [0.15, 0.15, 0.15], { name: key, sides: 6, rows: 4 }));
  clay.burns([0, 0.86, 0.35], 0.9, { smoke: 0 });
  clay.smokes([0, 3.6, 0], 1);
  clay.pole('wood', [w * 0.2, 0, 1.6], [w * 0.2, 0.5, 1.6], 0.24, CUT, 10);
  clay.lathe('iron', [w * 0.2, 0.5, 1.6], [[0.14, 0], [0.09, 0.08], [0.09, 0.14]], IRON, 4);
  clay.box('iron', [w * 0.2, 0.7, 1.6], [0.46, 0.13, 0.17], IRON);
  clay.tube('iron', [[w * 0.2 + 0.2, 0.72, 1.6], [w * 0.2 + 0.48, 0.74, 1.6]], [0.07, 0.012], IRON, 8);
}

/** Flat stones in the earth, close in the middle and scattered at the edge. */
function paving(clay, { radius, count }) {
  for (const { x, z, turn, key } of clay.strewn('flag', count, radius, 0.5)) {
    const r = clay.between(`${key}:r`, 0.26, 0.4), n = 6, y = 0.035 + clay.random(`${key}:y`) * 0.02, tint = clay.tone([1.15, 1.13, 1.05], key, 0.16);
    const at = (k, s, up) => { const a = turn + (k / n) * Math.PI * 2, q = r * s * (0.82 + 0.36 * clay.random(`${key}:${k % n}`)); return [x + Math.sin(a) * q, up, z + Math.cos(a) * q]; };
    for (let k = 0; k < n; k += 1) { clay.triangle('stone', [x, y, z], at(k, 0.92, y), at(k + 1, 0.92, y), tint); clay.quad('stone', at(k, 1, -0.03), at(k + 1, 1, -0.03), at(k + 1, 0.92, y), at(k, 0.92, y), shade(tint, 0.8)); }
  }
}

function boulder(clay, { radius: r, moss }) {
  const grey = clay.between('grey', 0.85, 1.2);
  clay.blob('stone', [0, r * 0.35, 0], [r * 1.2, r * 0.8, r], shade(STONE, grey), { dents: 0.13, sides: 11, rows: 7 });
  if (moss > 0) clay.blob('soft', [0.1 * r, r * 0.72, -0.1 * r], [r * 0.8 * moss, r * 0.46, r * 0.66 * moss], [0.11, 0.16, 0.035], { name: 'moss', dents: 0.12, sides: 10, rows: 6 });
}

export const CAMP = Object.freeze({
  campfire: { build: campfire, numbers: { radius: [0.7, 0.3, 2] } },
  cauldron: { build: cauldron, numbers: { radius: [0.42, 0.15, 1.2] }, choices: { fire: ['yes', 'no'] }, color: 'brew' },
  bench: { build: bench, numbers: { length: [1.9, 0.7, 5] } },
  awning: { build: awning, numbers: { width: [2.6, 1, 8], depth: [2.2, 1, 8], height: [2.2, 1.2, 5] }, color: 'tint' },
  'weapon-rack': { build: rack, numbers: { width: [1.5, 0.6, 5] } },
  target: { build: target, numbers: { radius: [0.5, 0.2, 1.2] } },
  dummy: { build: dummy, numbers: { height: [1.8, 1, 3] } },
  stores: { build: stores, numbers: { count: [4, 1, 24], radius: [0.8, 0, 5] }, choices: { kind: ['mixed', 'barrels', 'crates'] } },
  lantern: { build: lantern, numbers: { height: [2.4, 0.8, 5], reach: [0.55, 0, 1.5] }, color: 'light' },
  forge: { build: forge, numbers: { width: [1.8, 1, 4] } },
  paving: { build: paving, numbers: { radius: [3, 0.5, 14], count: [50, 1, 400] } },
  boulder: { build: boulder, numbers: { radius: [0.6, 0.1, 5], moss: [1, 0, 1.2] } },
});
