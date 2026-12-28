import { vector } from './FittingClay.js';

/** Beasts that lie or stand still, looking to the front, for places without the people's own animals. */
const { shade } = vector;
const DARK = [0.02, 0.015, 0.012], TUSK = [0.6, 0.54, 0.42];

function pig(clay, { tusks, tint }) {
  const skin = tint ?? (tusks > 0 ? [0.15, 0.085, 0.05] : [0.46, 0.24, 0.17]), belly = (up) => shade(skin, 0.6 + up * 0.55);
  clay.blob('soft', [0, 0.42, 0], [0.24, 0.25, 0.46], belly, { name: 'body', dents: 0.03, sides: 11, rows: 7 });
  clay.blob('soft', [0, 0.47, 0.48], [0.17, 0.18, 0.2], belly, { name: 'head', dents: 0.02 });
  clay.tube('soft', [[0, 0.42, 0.58], [0, 0.39, 0.75]], [0.105, 0.08], shade(skin, 0.95), 9);
  for (const s of [-1, 1]) {
    for (const z of [-0.28, 0.27]) clay.tube('soft', [[s * 0.13, 0.32, z], [s * 0.135, 0, z + 0.02]], [0.08, 0.05], shade(skin, 0.75), 7);
    clay.triangle('soft', [s * 0.06, 0.6, 0.46], [s * 0.17, 0.56, 0.44], [s * 0.15, 0.71, 0.53], shade(skin, 0.8));
    clay.blob('soft', [s * 0.1, 0.53, 0.62], [0.02, 0.02, 0.02], DARK, { name: `eye:${s}`, sides: 5, rows: 4, dents: 0 });
    if (tusks > 0) clay.tube('soft', [[s * 0.07, 0.36, 0.68], [s * 0.14, 0.4, 0.74], [s * 0.14, 0.5, 0.73]], [0.026, 0.02, 0.004], TUSK, 5);
  }
  if (tusks > 0) for (let i = 0; i < 9; i += 1) clay.lathe('soft', [0, 0.62 - Math.abs(i - 5) * 0.012, 0.42 - i * 0.09], [[0.035, 0], [0.003, 0.13]], shade(skin, 0.5), 4);
  clay.tube('soft', [[0, 0.52, -0.45], [0.05, 0.56, -0.52], [0, 0.6, -0.5]], [0.02, 0.016, 0.008], skin, 5);
}

function frog(clay, { tint }) {
  const skin = tint ?? [0.12, 0.17, 0.035], back = (up, k) => shade(skin, (0.7 + up * 0.5) * (Math.floor(k * 9 + up * 7) % 4 ? 1 : 0.62));
  clay.blob('soft', [0, 0.21, 0], [0.27, 0.21, 0.33], back, { name: 'body', dents: 0.05, sides: 11, rows: 7, tip: 0 });
  clay.blob('soft', [0, 0.25, 0.23], [0.22, 0.14, 0.18], back, { name: 'head', dents: 0.03 });
  for (const s of [-1, 1]) {
    clay.blob('soft', [s * 0.13, 0.38, 0.25], [0.06, 0.06, 0.06], [0.4, 0.33, 0.05], { name: `eye:${s}`, sides: 7, rows: 5, dents: 0 });
    clay.blob('soft', [s * 0.15, 0.39, 0.29], [0.025, 0.035, 0.025], DARK, { name: `slit:${s}`, sides: 5, rows: 4, dents: 0 });
    clay.blob('soft', [s * 0.27, 0.13, -0.12], [0.1, 0.13, 0.21], back, { name: `thigh:${s}` });
    clay.tube('soft', [[s * 0.2, 0.18, 0.18], [s * 0.27, 0.07, 0.26], [s * 0.25, 0.02, 0.38]], [0.05, 0.035, 0.03], skin, 6);
  }
}

function beetle(clay, { tint }) {
  const shell = tint ?? [0.045, 0.04, 0.075];
  clay.blob('soft', [0, 0.16, -0.06], [0.2, 0.17, 0.3], (up, k) => shade(shell, 0.7 + up * 0.8 + (Math.floor(k * 11) === 0 ? -0.4 : 0)), { name: 'shell', dents: 0, sides: 11, rows: 7 });
  clay.blob('soft', [0, 0.14, 0.27], [0.12, 0.09, 0.1], shade(shell, 0.7), { name: 'head', dents: 0 });
  for (const s of [-1, 1]) {
    clay.tube('soft', [[s * 0.05, 0.15, 0.34], [s * 0.1, 0.2, 0.46], [s * 0.02, 0.24, 0.52]], [0.022, 0.018, 0.004], shade(shell, 0.6), 5);
    for (const z of [-0.2, 0, 0.18]) clay.tube('soft', [[s * 0.14, 0.12, z], [s * 0.3, 0.17, z * 1.4], [s * 0.38, 0, z * 1.7]], [0.02, 0.016, 0.008], shade(shell, 0.6), 4);
  }
}

export const BEASTS = Object.freeze({
  pig: { build: pig, numbers: { tusks: [0, 0, 1] }, color: 'tint' },
  frog: { build: frog, numbers: {}, color: 'tint' },
  beetle: { build: beetle, numbers: {}, color: 'tint' },
});
