import { followLine, vector } from './FittingClay.js';
import { beds, carve, form, limb, merge, rock } from './blended.js';

const ROCK = [0.92, 0.88, 0.88], PALE = [1, 1, 1], HOT = [1, 0.5, 0.16];
const { shade } = vector;
const clamp = (v) => Math.min(1, Math.max(0, v));

/**
 * A hill of broken rock that is hollow and open to the front. One walks in, round a spur to a gallery at the back;
 * a shelf runs along the other side, and a shaft over the middle lets the day in.
 */
function den(clay, { width: w, depth: d, height: h, mouth }) {
  const half = Math.min(mouth, w * 0.92) / 2, high = Math.min(mouth * 0.55, h * 0.58), soft = w * 0.025;
  const lump = (name, x, y, z, rx, ry, rz, more) => rock(clay, name, [x * w, y * h, z * d], [rx * w, ry * h, rz * d], more);
  const masses = [
    lump('heart', 0, 0.2, -0.1, 0.48, 1, 0.43, { cuts: 26, rough: 0.2 }), lump('left', -0.34, 0.06, 0.1, 0.2, 0.7, 0.38), lump('right', 0.35, 0.06, 0.06, 0.2, 0.86, 0.42),
    lump('brow', 0.05, 0.66, 0.22, 0.38, 0.3, 0.22), lump('back', 0.27, 0.05, -0.34, 0.25, 0.72, 0.2), lump('back-left', -0.26, 0.05, -0.32, 0.24, 0.62, 0.22),
    lump('crown', 0.14, 0.86, -0.1, 0.17, 0.3, 0.2), lump('shoulder', -0.2, 0.72, -0.02, 0.18, 0.26, 0.22),
    ...Array.from({ length: 11 }, (_, n) => {
      const a = Math.PI * (0.24 + (n / 10) * 1.52), r = clay.between(`foot:${n}`, 0.045, 0.09);
      return rock(clay, `foot:${n}`, [Math.sin(a) * w * 0.47, r * w * 0.2, Math.cos(a) * d * 0.46], [r * w, r * w * clay.between(`tall:${n}`, 0.6, 1.5), r * w], { cuts: 12 });
    })];
  const hollows = [
    lump('hall', 0, 0, -0.06, 0.33, 0.58, 0.34, { cuts: 22, rough: 0.12 }), lump('gallery', 0.26, 0, -0.26, 0.14, 0.38, 0.14, { cuts: 14, rough: 0.12 }),
    rock(clay, 'mouth', [0, 0, d * 0.42], [half, high, d * 0.42], { cuts: 20, rough: 0.12 }), limb([[w * 0.03, h * 0.4, -d * 0.04], [w * 0.05, h * 1.3, -d * 0.1]], [w * 0.075, w * 0.06])];
  const ledges = [
    lump('ledge', -0.33, 0.06, -0.1, 0.12, 0.2, 0.26, { cuts: 14 }), lump('step', -0.24, 0.02, 0.06, 0.08, 0.1, 0.09, { cuts: 12 }), lump('spur', 0.19, 0, -0.39, 0.05, 0.56, 0.11, { cuts: 12 })];
  const all = (parts, p, k) => { let near = Infinity; for (const part of parts) near = merge(near, part(p), k); return near; };
  const layers = beds(clay, 'beds', h * 0.13, w * 0.022);
  /** Trodden rock, so low that one steps onto it. */
  const floor = ([x, y, z]) => Math.max(y - 0.04, (Math.hypot(x / (w * 0.4), (z + d * 0.06) / (d * 0.42)) - 1) * d * 0.4);
  const field = (p) => Math.min(floor(p), merge(carve(all(masses, p, soft) + layers(p), all(hollows, p, soft), w * 0.02), all(ledges, p, soft * 0.6), w * 0.02));
  form(clay, 'stone', field, [[-w * 0.6, -0.3, -d * 0.6], [w * 0.6, h * 1.2, d * 0.6]], Math.max(0.22, w * 0.021), (p) => shade(ROCK, 1 + clamp(-all(hollows, p, soft) + 0.5)), { deep: w * 0.05, crisp: true });
  // Teeth of rock over the mouth.
  for (let i = 0; i < 9; i += 1) {
    const x = ((i + 0.5) / 9 - 0.5) * half * 1.7, z = d * clay.between(`tooth-at:${i}`, 0.24, 0.34), long = clay.between(`long:${i}`, 0.05, 0.13) * h;
    let y = high * 0.5;
    while (y < h && field([x, y, z]) > 0) y += 0.1;
    if (y >= h || y - long < 2) continue;
    clay.lathe('stone', [x, y - long, z], [[0.01, 0], [long * 0.12, long * 0.5], [long * 0.32, long + 0.25]], clay.tone(ROCK, `tooth:${i}`, 0.2), 7);
  }
}

/** Living rock that a house is cut out of. Its front is a sheer face through the place itself, and all of it lies behind that. */
function crag(clay, { width: w, depth: d, height: h }) {
  const lump = (name, x, z, rx, ry, rz) => rock(clay, name, [x * w, 0, -z * d], [rx * w, ry * h, rz * d], { cuts: 20 });
  const masses = [lump('peak', 0.12, 0.3, 0.32, 1.24, 0.46), lump('shoulder', -0.24, 0.26, 0.26, 0.92, 0.42), lump('flank', 0.38, 0.24, 0.16, 0.7, 0.4), lump('spur', -0.06, 0.68, 0.3, 0.5, 0.34),
    lump('stack', 0.24, 0.5, 0.17, 0.96, 0.26), lump('block', -0.16, 0.48, 0.16, 0.8, 0.24), lump('foot', -0.4, 0.42, 0.14, 0.26, 0.3), lump('foot-right', 0.42, 0.62, 0.12, 0.2, 0.2)];
  const layers = beds(clay, 'beds', 1.1, 0.34);
  const field = (p) => {
    let near = Infinity;
    for (const mass of masses) near = merge(near, mass(p), 0.3);
    return carve(near + layers(p), -p[2], 0.1);
  };
  form(clay, 'stone', field, [[-w * 0.65, -0.35, -d * 1.2], [w * 0.65, h * 1.35, 0.6]], Math.max(0.24, w * 0.032), PALE, { crisp: true });
}

/** Molten rock on its way down, with a crust that breaks on it. */
function lava(clay, { at, points, width }) {
  const local = points.length > 1 ? points.map(([x, z]) => [x - at[0], z - at[1]]) : [[0, -3], [0, 3]];
  const line = followLine(local, 0.55, true), last = line.length - 1;
  const half = (i) => (width / 2) * (0.75 + clay.random(`wide:${i}`) * 0.4) * Math.min(1, 0.3 + (last - i) * 0.3, 0.3 + i * 0.3);
  const side = (i, s, y) => { const p = line[i], w = half(i) * s; return [p.x - p.dz * w, y, p.z + p.dx * w]; };
  for (let i = 1; i <= last; i += 1) {
    const heat = shade(HOT, clay.between(`heat:${i}`, 0.7, 1.1));
    clay.quad('glow', side(i - 1, -1, 0.05), side(i - 1, 1, 0.05), side(i, 1, 0.05), side(i, -1, 0.05), heat, undefined, Array(4).fill([0, 1, 0]));
    for (const s of [-1, 1]) {
      const [x, , z] = side(i, s * 1.08, 0), r = clay.between(`rim:${i}:${s}`, 0.2, 0.42);
      clay.blob('stone', [x, r * 0.15, z], [r * 1.25, r * 0.7, r], clay.tone([0.5, 0.46, 0.46], `rim:${i}:${s}`, 0.3), { name: `rim:${i}:${s}`, dents: 0.2, sides: 7, rows: 4, turn: i });
    }
    if (clay.random(`crust:${i}`) < 0.72) {
      const [x, , z] = side(i, clay.between(`crust-at:${i}`, -0.55, 0.55), 0), r = clay.between(`crust-size:${i}`, 0.16, 0.36);
      clay.lathe('stone', [x, 0.05, z], [[r, 0], [r * 0.9, 0.05], [0.01, 0.06]], clay.tone([0.34, 0.31, 0.31], `crust:${i}`, 0.3), 6);
    }
  }
  for (let i = 3; i < last; i += 7) clay.burns([line[i].x, 0.15, line[i].z], Math.min(1.6, width * 0.6), { open: false });
}

export const DEN = Object.freeze({
  den: { build: den, numbers: { width: [12, 3, 40], depth: [10, 3, 40], height: [6, 2, 20], mouth: [6, 1, 24] } },
  crag: { build: crag, numbers: { width: [8, 2, 40], depth: [6, 2, 30], height: [6, 1.4, 20] } },
  lava: { build: lava, points: true, numbers: { width: [1.4, 0.4, 8] } },
});
