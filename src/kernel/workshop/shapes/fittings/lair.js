import { vector } from './FittingClay.js';

const BONE = [0.6, 0.52, 0.38], GOLD = [0.62, 0.36, 0.06], GEMS = [[0.5, 0.02, 0.03], [0.02, 0.28, 0.12], [0.04, 0.1, 0.5]];
const { shade } = vector;

/** The bones of something large that lies on its belly: spine, ribs, skull and tail along x. */
function skeleton(clay, { length: l, ribs }) {
  const spine = (s) => [(s - 0.5) * l, l * 0.17 * Math.sin(Math.min(1, s * 1.35) * Math.PI) ** 0.7 + 0.06, Math.sin(s * 5) * l * 0.04];
  const thick = l * 0.0125, color = (key) => clay.tone(BONE, key, 0.12), knots = 26;
  for (let i = 0; i < knots; i += 1) { const [x, y, z] = spine(0.18 + (i / knots) * 0.82), r = thick * (1.7 - (i / knots) * 1.2); clay.blob('soft', [x, y, z], [l * 0.013, r * 1.1, r], color(`knot:${i}`), { name: `knot:${i}`, sides: 7, rows: 4 }); }
  for (let i = 0; i < ribs; i += 1) {
    const s = 0.26 + (i / ribs) * 0.34, [x, y, z] = spine(s), wide = l * (0.075 + 0.055 * Math.sin((i / ribs) * Math.PI));
    for (const side of [-1, 1]) {
      const whole = clay.random(`rib:${i}:${side}`) < 0.85 ? 1 : 0.55;
      clay.tube('soft', [0, 0.25, 0.5, 0.75, 1].map((t) => { const a = t * whole * 2.3; return [x + t * l * 0.02, y - (1 - Math.cos(a)) * y * 0.6, z + side * Math.sin(a) * wide]; }), [thick, thick * 0.9, thick * 0.75, thick * 0.6, thick * 0.25], color(`rib:${i}:${side}`), 6);
    }
  }
  const [x, y, z] = spine(0.16), k = l * 0.1;
  clay.blob('soft', [x - k * 0.35, y + k * 0.15, z], [k * 0.72, k * 0.46, k * 0.48], color('skull'), { name: 'skull', dents: 0.07, sides: 11, rows: 7 });
  clay.tube('soft', [[x - k * 0.6, y + k * 0.05, z], [x - k * 1.4, y - k * 0.12, z], [x - k * 1.95, y - k * 0.2, z]], [k * 0.38, k * 0.25, k * 0.16], color('snout'), 8);
  clay.tube('soft', [[x - k * 0.3, y - k * 0.3, z], [x - k * 1.1, y - k * 0.56, z], [x - k * 1.75, y - k * 0.55, z]], [k * 0.18, k * 0.16, k * 0.09], color('jaw'), 7);
  for (const side of [-1, 1]) {
    clay.blob('soft', [x - k * 0.62, y + k * 0.24, z + side * k * 0.35], [k * 0.16, k * 0.13, k * 0.08], [0.02, 0.015, 0.012], { sides: 8, rows: 5, dents: 0 });
    clay.tube('soft', [[x, y + k * 0.42, z + side * k * 0.25], [x + k * 0.7, y + k * 0.85, z + side * k * 0.5], [x + k * 1.35, y + k * 0.95, z + side * k * 0.52]], [k * 0.14, k * 0.09, k * 0.012], [0.2, 0.16, 0.11], 7);
    for (let i = 0; i < 6; i += 1) clay.lathe('soft', [x - k * (0.95 + i * 0.17), y - k * 0.34, z + side * k * (0.21 - i * 0.02)], [[0.003, -k * 0.16], [k * 0.045, 0]], BONE, 5);
  }
}

function bones(clay, { count, radius }) {
  for (const { x, z, turn, key } of clay.strewn('bone', count, radius, 0.18)) {
    const long = clay.between(`${key}:l`, 0.12, 0.32), [dx, dz] = [Math.sin(turn) * long, Math.cos(turn) * long], tint = clay.tone(BONE, key, 0.2);
    if (clay.random(`${key}:kind`) < 0.2) { clay.blob('soft', [x, 0.09, z], [0.1, 0.1, 0.12], tint, { name: key, turn }); continue; }
    clay.tube('soft', [-1, -0.8, 0.8, 1].map((s) => [x + dx * s, 0.04, z + dz * s]), [0.036, 0.018, 0.018, 0.036], tint, 6);
  }
}

/** A heap of coin with cups, gems and a chest in it. */
function hoard(clay, { radius: r }) {
  const high = r * 0.42, up = (d) => high * (1 - (d / r) ** 1.5);
  clay.lathe('soft', [0, 0, 0], [[r, 0], [r * 0.8, up(r * 0.8)], [r * 0.55, up(r * 0.55)], [r * 0.28, up(r * 0.28)], [0.01, high]], (i, k) => clay.tone(shade(GOLD, 0.62), `heap:${i}:${k}`, 0.2), 22);
  for (const { x, z, turn, key } of clay.strewn('coin', Math.round(130 * r), r * 1.12, 0.07)) {
    const d = Math.hypot(x, z), y = Math.max(0, d < r ? up(d) : 0) + 0.02, s = clay.between(`${key}:s`, 0.05, 0.08), n = 7, tip = clay.between(`${key}:tip`, -0.5, 0.5);
    const at = (k, h) => { const a = (k / n) * Math.PI * 2, [u, w] = [Math.sin(a) * s, Math.cos(a) * s]; return [x + u * Math.cos(turn) - w * Math.sin(turn), y + h + u * tip, z + u * Math.sin(turn) + w * Math.cos(turn)]; };
    const gold = clay.tone(GOLD, key, 0.4);
    for (let k = 0; k < n; k += 1) { clay.triangle('soft', [x, y + 0.02, z], at(k, 0.02), at(k + 1, 0.02), gold); clay.quad('soft', at(k, 0), at(k + 1, 0), at(k + 1, 0.02), at(k, 0.02), shade(gold, 0.6)); }
  }
  for (const { x, z, key } of clay.strewn('gem', Math.round(7 * r), r * 0.8, 0.2)) clay.lathe('glow', [x, up(Math.hypot(x, z)) + 0.02, z], [[0.005, -0.03], [0.06, 0.03], [0.045, 0.06], [0.005, 0.065]], shade(GEMS[Math.floor(clay.random(key) * 3)], 1.6), 6);
  for (const { x, z, key } of clay.strewn('cup', Math.round(3 * r), r * 0.7, 0.4)) clay.lathe('soft', [x, up(Math.hypot(x, z)), z], [[0.07, 0], [0.02, 0.04], [0.02, 0.12], [0.085, 0.18], [0.09, 0.28], [0.075, 0.28], [0.06, 0.2]], clay.tone(GOLD, key, 0.25), 9);
  const [cx, cz, y] = [r * 0.42, r * 0.36, up(r * 0.55)];
  clay.box('wood', [cx, y + 0.17, cz], [0.72, 0.36, 0.44], [1, 0.8, 0.6], 0.5);
  for (const s of [-0.26, 0.26]) clay.box('iron', [cx + s * Math.cos(0.5), y + 0.18, cz + s * Math.sin(0.5)], [0.06, 0.4, 0.47], [0.7, 0.7, 0.74], 0.5);
}

/** Black glass that broke out of the ground, one splinter taller than the others. */
function shards(clay, { height: h, count }) {
  for (let i = 0; i < count; i += 1) {
    const a = i * 2.4 + clay.random(`shard:${i}`), away = i === 0 ? 0 : h * clay.between(`far:${i}`, 0.12, 0.34), tall = h * (i === 0 ? 1 : clay.between(`tall:${i}`, 0.3, 0.72)), r = tall * clay.between(`thick:${i}`, 0.1, 0.16);
    const [dx, dz] = [Math.sin(a), Math.cos(a)], lean = i === 0 ? 0.08 : clay.between(`lean:${i}`, 0.2, 0.5);
    const at = (s) => [dx * (away + tall * lean * s), tall * s - 0.15, dz * (away + tall * lean * s)];
    // Flat faces, so each catches the light on its own.
    const ring = (s, k) => Array.from({ length: 5 }, (_, n) => { const [x, y, z] = at(s), b = (n / 5) * Math.PI * 2 + i; return [x + Math.sin(b) * r * k, y + (n % 2) * r * 0.25 * (s > 0.5 ? 1 : 0), z + Math.cos(b) * r * k]; });
    const rings = [ring(0, 1.1), ring(0.62, 0.86)], top = at(1);
    for (let n = 0; n < 5; n += 1) {
      const m = (n + 1) % 5, tint = shade([0.2, 0.18, 0.22], clay.between(`face:${i}:${n}`, 0.7, 1.5));
      clay.quad('stone', rings[0][n], rings[0][m], rings[1][m], rings[1][n], tint); clay.triangle('stone', rings[1][n], rings[1][m], top, shade(tint, 1.25));
    }
  }
}

/** Eggs in a bed of burnt stone, warm from within. */
function clutch(clay, { count, radius: r, tint }) {
  for (let i = 0; i < Math.round(r * 16); i += 1) { const a = (i / Math.round(r * 16)) * Math.PI * 2, s = clay.between(`rim:${i}`, 0.12, 0.24); clay.blob('stone', [Math.sin(a) * r, s * 0.5, Math.cos(a) * r], [s, s * 0.8, s], clay.tone([0.4, 0.37, 0.36], `rim:${i}`), { name: `rim:${i}`, sides: 7, rows: 5, dents: 0.18 }); }
  for (const { x, z, turn, key } of clay.strewn('egg', count, r * 0.62, 0.36)) {
    const high = clay.between(key, 0.3, 0.4);
    clay.blob('soft', [x, high * 0.8, z], [high * 0.68, high, high * 0.68], (up, k) => clay.tone(shade(tint ?? [0.26, 0.07, 0.04], 0.6 + up * 0.7), `${key}:${Math.floor(up * 6)}:${Math.floor(k * 10)}`, 0.3), { name: key, sides: 10, rows: 7, dents: 0.02, turn, tip: 0.16 });
  }
  clay.burns([0, 0.25, 0], 0.9, { open: false });
}

/** Ground that burned: cracked slabs with heat between them. */
function scorch(clay, { radius: r }) {
  clay.lathe('glow', [0, 0.012, 0], [[r * 0.8, 0], [0.01, 0.004]], [0.9, 0.4, 0.2], 18);
  for (const { x, z, turn, key } of clay.strewn('slab', Math.round(r * r * 6.5), r, 0.42)) {
    const s = 0.27 + clay.random(key) * 0.08, n = 6, y = 0.05 + clay.random(`${key}:y`) * 0.05, tint = clay.tone([0.26, 0.24, 0.24], key, 0.3);
    const at = (k, m, up) => { const a = turn + (k / n) * Math.PI * 2, q = s * m * (0.85 + 0.3 * clay.random(`${key}:${k % n}`)); return [x + Math.sin(a) * q, up, z + Math.cos(a) * q]; };
    for (let k = 0; k < n; k += 1) { clay.triangle('stone', [x, y, z], at(k, 0.93, y), at(k + 1, 0.93, y), tint); clay.quad('stone', at(k, 1, -0.02), at(k + 1, 1, -0.02), at(k + 1, 0.93, y), at(k, 0.93, y), shade(tint, 0.7)); }
  }
  clay.burns([0, 0.1, 0], r * 0.5, { open: false });
}

export const LAIR = Object.freeze({
  skeleton: { build: skeleton, numbers: { length: [6, 1, 30], ribs: [11, 3, 24] } },
  bones: { build: bones, numbers: { count: [12, 1, 120], radius: [1.4, 0.2, 10] } },
  hoard: { build: hoard, numbers: { radius: [1.4, 0.4, 5] } },
  shards: { build: shards, numbers: { height: [2.4, 0.4, 14], count: [6, 1, 16] } },
  clutch: { build: clutch, numbers: { count: [4, 1, 14], radius: [0.9, 0.4, 3] }, color: 'tint' },
  scorch: { build: scorch, numbers: { radius: [2, 0.5, 10] } },
});
