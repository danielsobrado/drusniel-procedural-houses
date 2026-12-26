import type { Frame } from '../RoomBuilder';
import { shaded, STRAW } from '../stuff';
import { basket, boards, foldedCloth, hook, jug, legs, moved, mug, pick, sack, tumbler, type Furniture, type Kit } from './Furniture';

const STAVES = [[0, 0.86], [0.04, 0.88], [0.25, 0.98], [0.5, 1.03], [0.75, 0.98], [0.96, 0.88], [1, 0.86], [1, 0.79], [0.965, 0.785]] as const;
const HOOPS = [0.05, 0.24, 0.72, 0.91];

/** Staves between hoops, with a sunk head. Lying, its two ends show. */
function cask({ b, style }: Kit, frame: Frame, radius: number, length: number, axis: 'y' | 'z' = 'y', y = 0): void {
  const from = axis === 'y' ? 0 : -length / 2;
  b.turned(frame, 0, 0, STAVES.map(([along, wide]) => [from + along * length, wide * radius] as const), style.top, { sides: 16, axis, y });
  for (const at of HOOPS) b.turned(frame, 0, 0, [[from + at * length, radius * 0.9], [from + at * length, radius * (at > 0.1 && at < 0.9 ? 1.03 : 0.925)], [from + (at + 0.045) * length, radius * (at > 0.1 && at < 0.9 ? 1.035 : 0.925)], [from + (at + 0.045) * length, radius * 0.9]], style.metal, { sides: 16, axis, y });
}

/** Pots, mugs and gaps, as a shelf in use has them. */
export function crockery(kit: Kit, frame: Frame, y: number, z: number, width: number, bare = 0.3): void {
  const { style, random } = kit;
  for (let x = -width / 2 + 0.1; x < width / 2 - 0.08; x += 0.15 + random() * 0.1) {
    const [kind, of] = [random(), pick(style.clays, random)];
    if (kind < bare) continue;
    if (kind < bare + 0.25) mug(kit, frame, x, y, z, of, random() * 6);
    else if (kind < bare + 0.45) jug(kit, frame, x, y, z, of, random() * 6);
    else if (kind < 0.9) kit.b.turned(frame, x, z, [[y, 0.045], [y + 0.05, 0.068], [y + 0.12, 0.05], [y + 0.145, 0.055], [y + 0.145, 0.045], [y + 0.1, 0.04]], of, { sides: 12 });
    else tumbler(kit, frame, x, y, z, style.glass);
  }
}

/** Great casks on their cradle, a tap in each, a pail under the first. */
export const casks: Furniture = {
  id: 'casks', size: [2.5, 1.05], stands: 'wall', front: 0.8, near: ['away'], tall: true,
  draw(kit, frame) {
    const { b, style } = kit;
    for (const z of [-0.36, 0.32]) b.box(frame, [-1.25, 0, z - 0.07], [1.25, 0.2, z + 0.07], style.frame, { bevel: 0.012 });
    for (const x of [-0.82, 0, 0.82]) {
      const at = moved(frame, x, 0, -0.05);
      cask(kit, at, 0.385, 0.92, 'z', 0.57);
      for (const side of [-1, 1]) for (const z of [-0.31, 0.37]) b.box(moved(at, side * 0.27, 0.2, z), [-0.06, 0, -0.06], [0.06, 0.12, 0.06], style.frame, { taper: 0.015 });
      b.turned(at, 0, 0, [[0.44, 0.022], [0.53, 0.018], [0.535, 0.026], [0.57, 0.024]], style.pot, { sides: 8, axis: 'z', y: 0.31 });
      b.box(at, [-0.008, 0.31, 0.515], [0.008, 0.375, 0.535], style.pot, { bevel: 0.003 });
    }
    // Two small ones lie in the hollows between the great ones.
    for (const x of [-0.41, 0.41]) cask(kit, moved(frame, x, 0, -0.08), 0.235, 0.56, 'z', 1.065);
    b.turned(frame, -0.82, 0.5, [[0, 0.12], [0.24, 0.155], [0.25, 0.143], [0.03, 0.11]], style.top, { sides: 12 });
  }
};

export const barrels: Furniture = {
  id: 'barrels', size: [1.2, 0.62], stands: 'wall', front: 0.3, near: ['away', 'casks'],
  draw(kit, frame) {
    const { random, style } = kit;
    for (const x of [-0.3, 0.3]) cask(kit, moved(frame, x, 0, (random() - 0.5) * 0.04, random() * 6), 0.265 + random() * 0.02, 0.78 + random() * 0.1);
    mug(kit, frame, -0.32, 0.77, 0.02, pick(style.clays, random), random() * 6);
  }
};

export const crates: Furniture = {
  id: 'crates', size: [1, 0.6], stands: 'wall', front: 0.3, near: ['away'],
  draw(kit, frame) {
    const { b, style, random } = kit;
    const crate = (x: number, y: number, size: number, open: boolean): void => {
      const at = moved(frame, x, y, 0, (random() - 0.5) * 0.12);
      const half = size / 2;
      for (let k = 0; k < 3; k += 1) {
        const [y0, y1] = [(size * k) / 3 + 0.004, (size * (k + 1)) / 3 - 0.004];
        for (const z of [-half, half - 0.018]) b.box(at, [-half, y0, z], [half, y1, z + 0.018], style.top, { tint: 0.3, skew: 0.002 });
        for (const side of [-half, half - 0.018]) b.box(at, [side, y0, -half], [side + 0.018, y1, half], style.top, { tint: 0.3, skew: 0.002 });
      }
      for (const cx of [-1, 1]) for (const cz of [-1, 1]) b.box(at, [cx * (half - 0.02) - 0.022, 0, cz * (half - 0.02) - 0.022], [cx * (half - 0.02) + 0.022, size - 0.01, cz * (half - 0.02) + 0.022], style.frame);
      if (open) b.box(at, [-half + 0.02, size * 0.7, -half + 0.02], [half - 0.02, size * 0.82, half - 0.02], STRAW, { skew: 0.02 });
      else for (let k = 0; k < 3; k += 1) b.box(at, [-half, size - 0.018, -half + (size * k) / 3], [half, size, -half + (size * (k + 1)) / 3 - 0.006], style.top, { tint: 0.3, skew: 0.002 });
    };
    crate(-0.24, 0, 0.46, false);
    crate(0.26, 0, 0.42, random() < 0.6);
    if (random() < 0.7) crate(-0.22, 0.46, 0.34, true);
  }
};

export const chest: Furniture = {
  id: 'chest', size: [0.95, 0.5], stands: 'wall', front: 0.5, near: ['bed'],
  draw(kit, frame) {
    const { b, style, random } = kit;
    b.box(frame, [-0.45, 0.05, -0.23], [0.45, 0.4, 0.22], style.top, { bevel: 0.004 });
    for (const x of [-0.42, 0.42]) for (const z of [-0.2, 0.19]) b.box(frame, [x - 0.04, 0, z - 0.035], [x + 0.04, 0.4, z + 0.035], style.frame);
    b.box(frame, [-0.47, 0.4, -0.24], [0.47, 0.47, 0.24], style.top, { bevel: 0.022 });
    for (const x of [-0.29, 0.29]) {
      b.box(frame, [x - 0.022, 0.06, 0.218], [x + 0.022, 0.4, 0.232], style.metal, { skew: 0.002 });
      b.box(frame, [x - 0.022, 0.39, -0.245], [x + 0.022, 0.476, 0.246], style.metal, { bevel: 0.018, skew: 0.002 });
    }
    b.box(frame, [-0.045, 0.3, 0.218], [0.045, 0.43, 0.25], style.metal, { bevel: 0.006 });
    if (random() < 0.5) foldedCloth(kit, frame, 0.12, 0.471, 0, pick(style.cloths, random));
  }
};

export const shelf: Furniture = {
  id: 'shelf', size: [1.3, 0.36], stands: 'wall', front: 0.6, near: ['hearth', 'counter'], tall: true,
  draw(kit, frame) {
    const { b, style, random } = kit;
    for (const side of [-1, 1]) b.box(frame, [side * 0.63 - 0.022, 0, -0.17], [side * 0.63 + 0.022, 1.86, 0.15], style.frame);
    b.box(frame, [-0.61, 0.1, -0.175], [0.61, 1.85, -0.16], shaded(style.frame, 0.7));
    for (const y of [0.12, 0.58, 1.04, 1.5]) {
      b.box(frame, [-0.612, y, -0.16], [0.612, y + 0.028, 0.14], style.top, { bevel: 0.004 });
      if (y === 0.12 && random() < 0.7) {
        basket(kit, frame, -0.3, y + 0.028, -0.01, STRAW, 0.13, 0.15);
        basket(kit, frame, 0.18, y + 0.028, -0.01, STRAW, 0.12, 0.12);
      } else crockery(kit, frame, y + 0.028, -0.01, 1.15, 0.35);
    }
    b.box(frame, [-0.69, 1.86, -0.18], [0.69, 1.91, 0.18], style.frame, { bevel: 0.016 });
  }
};

/** A rail with pegs: a heavy cloak, a cap, and a tray for what drips from them. */
export const pegs: Furniture = {
  id: 'pegs', size: [1.4, 0.34], stands: 'wall', front: 0.5, near: ['door'], tall: true,
  draw(kit, frame) {
    const { b, style, random } = kit;
    b.box(frame, [-0.7, 1.62, -0.17], [0.7, 1.74, -0.14], style.frame, { bevel: 0.006 });
    const places = [-0.55, -0.18, 0.18, 0.55];
    for (const x of places) b.beam(frame, [x, 1.68, -0.14], [x, 1.715, -0.05], 0.012, style.top);
    for (const x of places) {
      if (random() < 0.35) continue;
      const [of, phase, wide, long] = [pick(style.cloths, random), random() * 6, 0.17 + random() * 0.05, 0.75 + random() * 0.35];
      b.sheet(frame, 9, 7, (u, v) => {
        const spread = 0.2 + 0.8 * Math.sqrt(Math.min(1, v * 3.2));
        return [x + (u - 0.5) * 2 * wide * spread, 1.7 - v * long, -0.075 + Math.sin(u * 15 + phase) * 0.028 * spread + Math.sin(u * Math.PI) * 0.05 * spread];
      }, of);
    }
    b.box(frame, [-0.66, 0, -0.15], [0.66, 0.035, 0.15], style.metal, { bevel: 0.006 });
    for (const x of [-0.4, 0.22]) for (const side of [-0.055, 0.055]) {
      b.box(frame, [x + side - 0.042, 0.036, -0.1], [x + side + 0.042, 0.1, 0.13], shaded(style.frame, 0.6), { bevel: 0.025, skew: 0.005 });
      b.box(frame, [x + side - 0.04, 0.09, -0.1], [x + side + 0.04, 0.29, 0], shaded(style.frame, 0.6), { bevel: 0.008, skew: 0.006 });
    }
  }
};

export const baskets: Furniture = {
  id: 'baskets', size: [0.9, 0.55], stands: 'wall', front: 0.3, near: ['net', 'door'],
  draw(kit, frame) {
    const { b, style, random } = kit;
    basket(kit, frame, -0.2, 0, 0, STRAW, 0.24, 0.24);
    for (let i = 0; i < 7; i += 1) b.turned(moved(frame, -0.2 + Math.sin(i * 0.9) * 0.12 * (i > 0 ? 1 : 0), 0.14, Math.cos(i * 0.9) * 0.12 * (i > 0 ? 1 : 0)), 0, 0, [[0, 0.03], [0.03, 0.05], [0.07, 0.048], [0.095, 0.02]], pick(style.clays, random), { sides: 8 });
    basket(kit, frame, 0.27, 0, 0.04, STRAW, 0.17, 0.16);
  }
};

export const sacks: Furniture = {
  id: 'sacks', size: [1.1, 0.6], stands: 'wall', front: 0.3, near: ['away', 'oven'],
  draw(kit, frame) {
    for (const [x, z, size] of [[-0.3, -0.03, 1], [0.13, 0, 0.9], [0.4, 0.07, 0.72]] as const) sack(kit, frame, x, z, kit.style.linen, size);
  }
};

/** Hay behind bars, and a trough under it. */
export const manger: Furniture = {
  id: 'manger', size: [1.7, 0.6], stands: 'wall', front: 1.2, near: ['away'], tall: true,
  draw({ b, style, random }, frame) {
    b.box(frame, [-0.85, 0.34, -0.28], [0.85, 0.4, 0.24], style.frame);
    for (const z of [-0.28, 0.2]) b.box(frame, [-0.85, 0.4, z], [0.85, 0.68, z + 0.05], style.top, { bevel: 0.01, tint: 0.3 });
    for (const x of [-0.8, 0.8]) b.box(frame, [x - 0.06, 0, -0.26], [x + 0.06, 0.68, 0.22], style.frame);
    b.box(frame, [-0.75, 0.42, -0.22], [0.75, 0.56, 0.19], STRAW, { skew: 0.04, bevel: 0.03 });
    b.box(frame, [-0.76, 1.05, -0.28], [0.76, 1.6, -0.1], STRAW, { skew: 0.05, bevel: 0.05 });
    for (let x = -0.76; x < 0.8; x += 0.19) b.beam(frame, [x, 0.98, -0.2], [x + random() * 0.02, 1.7, 0.08], 0.017, style.frame);
    for (const [y, z] of [[0.98, -0.2], [1.7, 0.08]] as const) b.beam(frame, [-0.85, y, z], [0.85, y, z], 0.028, style.frame);
  }
};

/** Dry herbs, and tools on their hooks. */
export const toolRack: Furniture = {
  id: 'tool-rack', size: [1.5, 0.3], stands: 'wall', front: 0.5, near: ['workbench', 'forge'], tall: true,
  draw(kit, frame) {
    const { b, style, random } = kit;
    for (const y of [1.15, 1.7]) b.box(frame, [-0.75, y, -0.15], [0.75, y + 0.09, -0.12], style.frame, { bevel: 0.006 });
    for (let x = -0.62; x < 0.66; x += 0.25) {
      hook(kit, frame, x, 1.73, -0.1, 0.05);
      if (random() < 0.25) continue;
      const long = 0.28 + random() * 0.3;
      b.beam(frame, [x + 0.02, 1.69, -0.09], [x + 0.02, 1.69 - long, -0.09], 0.013, style.top);
      const y = 1.69 - long;
      if (random() < 0.5) b.box(frame, [x - 0.06, y - 0.06, -0.12], [x + 0.1, y + 0.01, -0.06], style.metal, { bevel: 0.008 });
      else b.box(frame, [x - 0.01, y - 0.2, -0.095], [x + 0.05, y, -0.085], style.metal, { taper: 0.004 });
    }
  }
};

/** Where drink is sold: a plank front, a board worn pale, and what waits on it. */
export const counter: Furniture = {
  id: 'counter', size: [2.1, 1.5], stands: 'wall', front: 0.7, near: ['casks', 'away'],
  draw(kit, frame) {
    const { b, style, random } = kit;
    // The host stands between it and the wall.
    const z = 0.42;
    for (let x = -1; x < 0.99; x += 0.2) b.box(frame, [x + 0.003, 0.06, z + 0.16], [x + 0.197, 1, z + 0.185], style.frame, { tint: 0.3, skew: 0.002 });
    b.box(frame, [-1.03, 0, z + 0.15], [1.03, 0.09, z + 0.2], style.frame, { bevel: 0.008 });
    for (const side of [-1, 1]) b.box(frame, [side * 1 - 0.03, 0, z - 0.2], [side * 1 + 0.03, 1, z + 0.18], style.frame);
    b.box(frame, [-0.98, 0.5, z - 0.2], [0.98, 0.53, z + 0.15], style.top);
    boards(kit, moved(frame, 0, 0, z), 2.16, 0.52, 1, 1.06, style.top, 2, 0.014);
    mug(kit, frame, -0.72, 1.06, z + 0.08, pick(style.clays, random), 1);
    mug(kit, frame, -0.58, 1.06, z - 0.02, pick(style.clays, random), 3);
    tumbler(kit, frame, 0.55, 1.06, z, style.glass);
    jug(kit, frame, 0.72, 1.06, z + 0.05, pick(style.clays, random), 5);
    foldedCloth(kit, frame, 0.05, 1.06, z - 0.06, style.linen);
    crockery(kit, moved(frame, 0, 0, z), 0.53, 0, 1.7, 0.5);
  }
};

export const workbench: Furniture = {
  id: 'workbench', size: [1.8, 0.7], stands: 'wall', front: 0.7, fire: [-0.6, 1.1, 0, 0.22], near: ['window'],
  draw(kit, frame) {
    const { b, style, random } = kit;
    legs(kit, frame, 1.7, 0.62, 0.84, 0.11);
    boards(kit, frame, 1.8, 0.68, 0.84, 0.92, style.top, 2, 0.012);
    b.box(frame, [-0.8, 0.2, -0.28], [0.8, 0.235, 0.28], style.frame);
    b.turned(frame, -0.6, -0.12, [[0.92, 0.05], [0.935, 0.055], [0.94, 0.02], [1.03, 0.016]], style.metal, { sides: 10 });
    b.turned(frame, -0.6, -0.12, [[1.035, 0.004], [1.05, 0.011], [1.1, 0.001]], { tone: [0.9, 0.34, 0.07], surface: style.metal.surface }, { sides: 6, glow: true });
    b.box(frame, [0.62, 0.92, 0.08], [0.8, 1.02, 0.36], style.frame, { bevel: 0.01 });
    b.beam(frame, [0.1, 0.935, -0.1], [0.42, 0.935, 0.06], 0.013, style.top);
    b.box(frame, [0.4, 0.92, 0.02], [0.47, 0.985, 0.14], style.metal, { bevel: 0.006 });
    for (let i = 0; i < 4; i += 1) b.box(moved(frame, -0.2 + i * 0.05, 0.92, 0.1 + random() * 0.06, random()), [-0.03, 0, -0.01], [0.03, 0.006, 0.01], style.top, { skew: 0.004 });
    basket(kit, frame, 0.35, 0.235, 0, STRAW, 0.17, 0.17);
    crockery(kit, moved(frame, -0.35, 0, 0), 0.235, 0, 0.7, 0.4);
  }
};
