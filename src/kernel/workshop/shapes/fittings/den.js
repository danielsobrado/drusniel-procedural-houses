import { followLine, vector } from './FittingClay.js';

const ROCK = [0.92, 0.88, 0.88], HOT = [1, 0.5, 0.16];
const { shade } = vector;
/** Columns and rows of a den's rock, and how thick it is against its width. */
const ROUND = 30, UP = 9, THICK = 0.13;

/** A hollow hill of broken rock that is open to the front. One walks into it. */
function den(clay, { width, depth, height, mouth }) {
  const open = Math.asin(Math.min(0.92, mouth / width)), high = Math.min(mouth * 0.55, height * 0.68);
  const lump = (i, j) => (j === UP ? 0.5 : clay.random(`rock:${((i % ROUND) + ROUND) % ROUND}:${j}`));
  /** `shell` is 1 on the outside and smaller within. */
  const at = (i, j, shell) => {
    const a = (i / ROUND) * Math.PI * 2, b = (j / UP) * Math.PI / 2, wild = 0.9 + lump(i, j) * 0.24, flat = Math.cos(b) ** 0.72 * shell * wild;
    return [Math.sin(a) * flat * width / 2, j === 0 ? -0.15 : Math.sin(b) * height * (shell - (1 - shell) * 0.4) * (0.92 + lump(i, j) * 0.18), Math.cos(a) * flat * depth / 2];
  };
  const gone = (i, j) => {
    const a = ((i + 0.5) / ROUND) * Math.PI * 2, from = Math.min(a, Math.PI * 2 - a), up = Math.sin(((j + 0.5) / UP) * Math.PI / 2) * height;
    return from < open * Math.sqrt(Math.max(0, 1 - (up / high) ** 2));
  };
  const face = (corners, away, tint) => {
    const [a, b, c] = corners, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    clay.triangle('stone', ...(normal[0] * away[0] + normal[1] * away[1] + normal[2] * away[2] < 0 ? [a, c, b] : corners), tint);
  };
  const patch = ([a, b, c, d], away, tint, other) => { face([a, b, c], away, tint); face([a, c, d], away, shade(tint, other)); };
  const inner = 1 - THICK * 2;
  for (let i = 0; i < ROUND; i += 1) for (let j = 0; j < UP; j += 1) {
    if (gone(i, j)) continue;
    const tint = clay.tone(ROCK, `face:${i}:${j}`, 0.3), other = clay.between(`other:${i}:${j}`, 0.78, 1.15);
    const cell = (shell) => [at(i, j, shell), at(i + 1, j, shell), at(i + 1, j + 1, shell), at(i, j + 1, shell)], [outer, hollow] = [cell(1), cell(inner)];
    const middle = outer[0].map((v, k) => (v + outer[2][k]) / 2);
    patch(outer, middle, tint, other); patch(hollow, middle.map((v) => -v), shade(tint, 0.7), other);
    // The rock is as thick as one sees at the mouth.
    for (const [di, dj, p, q] of [[-1, 0, 0, 3], [1, 0, 1, 2], [0, -1, 0, 1]]) {
      if (j + dj < 0 || !gone(i + di, j + dj)) continue;
      const other = [0, 1, 2, 3].filter((k) => k !== p && k !== q);
      patch([outer[p], outer[q], hollow[q], hollow[p]], outer[p].map((v, k) => v + outer[q][k] - outer[other[0]][k] - outer[other[1]][k]), shade(tint, 1.1), 0.9);
    }
  }
  // Teeth of rock over the mouth, and rubble at its foot.
  for (let i = -6; i < 6; i += 1) {
    const column = (i + ROUND) % ROUND;
    let j = 0;
    while (j < UP && gone(column, j)) j += 1;
    if (j === 0 || clay.random(`tooth:${i}`) < 0.3) continue;
    const [p, q] = [at(column, j, 0.95), at(column + 1, j, 0.95)], long = clay.between(`long:${i}`, 0.4, 1.1), [x, y, z] = p.map((v, k) => (v + q[k]) / 2);
    clay.lathe('stone', [x, y - long, z], [[0.01, 0], [0.1, long * 0.5], [0.26, long + 0.2]], clay.tone(ROCK, `tooth:${i}`, 0.2), 6);
  }
  for (let n = 0; n < 18; n += 1) {
    const a = open * 1.1 + ((n + 0.5) / 18) * (Math.PI * 2 - open * 2.2), r = clay.between(`foot:${n}`, 0.25, 0.8), far = 1.02 + clay.random(`off:${n}`) * 0.08;
    clay.blob('stone', [Math.sin(a) * width / 2 * far, r * 0.3, Math.cos(a) * depth / 2 * far], [r, r * 0.8, r * 0.9], clay.tone(ROCK, `foot:${n}`, 0.25), { name: `foot:${n}`, dents: 0.22, sides: 7, rows: 5, turn: n });
  }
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
  lava: { build: lava, points: true, numbers: { width: [1.4, 0.4, 8] } },
});
