import type { Frame } from '../RoomBuilder';
import { FLOUR, SOOT, shaded } from '../stuff';
import { basket, flame, hook, legs, boards, loaf, moved, sack, type Furniture, type Kit } from './Furniture';

const BACK = -0.31;

/** Rough courses on both sides of an opening, darker where the smoke goes. */
function cheeks({ b, style, random }: Kit, frame: Frame, half: number, top: number, front: number): void {
  for (const side of [-1, 1]) {
    for (let y = 0, course = 0; y < top; course += 1) {
      const next = top - y < 0.3 ? top : y + 0.17 + random() * 0.1;
      const wide = 0.3 + random() * 0.08;
      const face = front - random() * 0.03;
      const of = shaded(style.stone, 1 - 0.22 * (y / top));
      const [x0, x1] = side < 0 ? [-half - wide, -half] : [half, half + wide];
      if (course % 2 === 0) b.box(frame, [x0, y, BACK], [x1, next - 0.007, face], of, { skew: 0.01, tint: 0.3, bevel: 0.014 });
      else {
        const seam = (x0 + x1) / 2 + (random() - 0.5) * 0.08;
        b.box(frame, [x0, y, BACK], [seam - 0.004, next - 0.007, face], of, { skew: 0.008, tint: 0.3, bevel: 0.012 });
        b.box(frame, [seam + 0.004, y, BACK], [x1, next - 0.007, face - 0.012], of, { skew: 0.008, tint: 0.3, bevel: 0.012 });
      }
      y = next;
    }
  }
}

/** The breast above a fire, narrower with each course up to the ceiling, and black over the opening. */
function breast({ b, style, random, height }: Kit, frame: Frame, from: number, wide: number, front: number): void {
  for (let y = from, course = 0; y < height - 0.02; course += 1) {
    const top = height - y < 0.4 ? height : y + 0.24 + random() * 0.12;
    const half = Math.max(0.44, wide - course * 0.07);
    const face = Math.max(0.02, front - course * 0.03);
    const soot = 1 - 0.55 * Math.max(0, 1 - course / 3);
    const seams = [-half, -half * 0.33 + (random() - 0.5) * 0.14, half * 0.33 + (random() - 0.5) * 0.14, half];
    if (course % 2 === 1) seams.splice(1, 1);
    for (let i = 0; i + 1 < seams.length; i += 1) {
      b.box(frame, [seams[i]! + 0.004, y, BACK], [seams[i + 1]! - 0.004, top - 0.007, face], shaded(style.stone, soot), { skew: 0.008, tint: 0.26, bevel: 0.012 });
    }
    y = top;
  }
}

function logs(kit: Kit, frame: Frame, y: number): void {
  const { b, style, random } = kit;
  for (const [x, z, turn, up] of [[-0.02, -0.08, 0.12, 0], [0.03, 0.08, -0.1, 0], [0, 0, 0.7, 0.085]] as const) {
    b.turned(moved(frame, x, y + up, z, turn), 0, 0, [[-0.27, 0.05], [0, 0.056], [0.27, 0.046]], shaded(style.frame, 0.5), { sides: 7, axis: 'x', y: 0.05 });
  }
  for (let i = 0; i < 11; i += 1) {
    const x = (random() - 0.5) * 0.44;
    // Highest over the middle, where the wood is hottest.
    flame(kit, frame, x, y + 0.05, (random() - 0.5) * 0.18, 0.12 + random() * 0.1 + 0.2 * (1 - Math.abs(x) / 0.22), 0.034 + random() * 0.03);
  }
}

export const hearth: Furniture = {
  id: 'hearth', size: [1.75, 0.62], stands: 'wall', front: 0.9, fire: [0, 0.4, 0.05, 1], near: ['flue'], tall: true,
  draw(kit, frame) {
    const { b, style } = kit;
    cheeks(kit, frame, 0.52, 1.02, 0.26);
    b.box(frame, [-0.54, 0, BACK], [0.54, 1.04, BACK + 0.05], SOOT);
    // Clean before the fire, where it is swept.
    b.box(frame, [-0.88, 0, 0.02], [0.02, 0.055, 0.62], style.flags, { skew: 0.01, bevel: 0.012 });
    b.box(frame, [0.03, 0, 0.02], [0.88, 0.05, 0.6], style.flags, { skew: 0.01, bevel: 0.012 });
    b.box(frame, [-0.52, 0, BACK + 0.04], [0.52, 0.045, 0.04], SOOT);
    b.box(frame, [-0.98, 1.02, BACK], [0.98, 1.21, 0.34], shaded(style.beam, 0.75), { skew: 0.014, bevel: 0.018 });
    breast(kit, frame, 1.21, 0.84, 0.22);
    logs(kit, frame, 0.05);
    // A pot on its crane, and a poker against the cheek.
    b.beam(frame, [-0.46, 0.86, -0.1], [0.2, 0.86, -0.1], 0.012, style.metal);
    b.beam(frame, [-0.46, 0.1, -0.1], [-0.46, 0.9, -0.1], 0.014, style.metal);
    hook(kit, frame, 0.12, 0.86, -0.1, 0.12);
    b.turned(frame, 0.12, -0.1, [[0.48, 0.06], [0.51, 0.12], [0.6, 0.145], [0.68, 0.125], [0.685, 0.112], [0.6, 0.12]], style.pot, { sides: 14 });
    b.beam(frame, [0.01, 0.67, -0.1], [0.12, 0.76, -0.1], 0.005, style.metal);
    b.beam(frame, [0.23, 0.67, -0.1], [0.12, 0.76, -0.1], 0.005, style.metal);
    b.beam(frame, [0.8, 0.05, 0.46], [0.72, 0.84, 0.31], 0.009, style.metal);
    const [first, second] = [style.clays[0], style.clays[1]];
    if (first) b.turned(frame, -0.62, 0.12, [[1.21, 0.045], [1.26, 0.075], [1.35, 0.05], [1.39, 0.055], [1.39, 0.045], [1.3, 0.04]], first, { sides: 12 });
    if (second) b.turned(frame, -0.42, 0.16, [[1.21, 0.035], [1.25, 0.052], [1.3, 0.04], [1.3, 0.034]], second, { sides: 12 });
  }
};

/** A plastered dome with a mouth, wood under it and loaves before it. */
export const oven: Furniture = {
  id: 'oven', size: [1.9, 1.3], stands: 'wall', front: 1, fire: [0, 0.98, 0.45, 0.7], near: ['flue'], tall: true,
  draw(kit, frame) {
    const { b, style, random, height } = kit;
    for (const [x0, x1] of [[-0.95, -0.42], [0.42, 0.95]] as const) {
      for (let y = 0; y < 0.72; y += 0.24) b.box(frame, [x0, y, -0.65], [x1, y + 0.235, 0.62], style.stone, { skew: 0.01, tint: 0.3, bevel: 0.012 });
    }
    b.box(frame, [-0.42, 0, -0.65], [0.42, 0.72, -0.5], SOOT);
    b.box(frame, [-0.98, 0.72, -0.65], [0.98, 0.84, 0.65], style.flags, { skew: 0.008, bevel: 0.014 });
    for (let i = 0; i < 9; i += 1) b.turned(frame, -0.3 + (i % 5) * 0.15, 0, [[-0.4, 0.06], [0.5, 0.055 + random() * 0.012]], style.frame, { sides: 7, axis: 'z', y: 0.07 + Math.floor(i / 5) * 0.12 });
    const dome = [[0.84, 0.86], [1.05, 0.84], [1.25, 0.72], [1.42, 0.5], [1.52, 0.2]] as const;
    b.turned(moved(frame, 0, 0, -0.02), 0, 0, dome.map(([y, r]) => [y, Math.min(r, 0.63)] as const), shaded(style.linen, 0.95), { sides: 18 });
    b.box(frame, [-0.3, 0.84, 0.45], [-0.2, 1.2, 0.66], style.stone, { bevel: 0.01 });
    b.box(frame, [0.2, 0.84, 0.45], [0.3, 1.2, 0.66], style.stone, { bevel: 0.01 });
    b.box(frame, [-0.34, 1.18, 0.45], [0.34, 1.31, 0.67], shaded(style.stone, 0.6), { bevel: 0.012 });
    b.box(frame, [-0.2, 0.845, 0.44], [0.2, 1.18, 0.62], SOOT);
    for (let i = 0; i < 4; i += 1) flame(kit, frame, -0.12 + i * 0.08, 0.85, 0.634, 0.1 + random() * 0.08, 0.02);
    for (let y = 1.4; y < height - 0.02; y += 0.3) b.box(frame, [-0.26, y, -0.65], [0.26, Math.min(height, y + 0.295), -0.2], shaded(style.stone, 0.85), { skew: 0.008, bevel: 0.01 });
  }
};

/** A raised fire of a smith, with its hood, bellows and tongs. */
export const forge: Furniture = {
  id: 'forge', size: [1.9, 0.95], stands: 'wall', front: 1.1, fire: [0, 1, 0.1, 1], near: ['flue'], tall: true,
  draw(kit, frame) {
    const { b, style, random, height } = kit;
    for (let y = 0, course = 0; y < 0.72; y += 0.24, course += 1) {
      const seams = course % 2 ? [-0.95, -0.2, 0.42, 0.95] : [-0.95, -0.45, 0.15, 0.95];
      for (let i = 0; i < 3; i += 1) b.box(frame, [seams[i]! + 0.004, y, -0.47], [seams[i + 1]! - 0.004, y + 0.234, 0.45 - random() * 0.02], style.stone, { skew: 0.008, tint: 0.3, bevel: 0.014 });
    }
    b.box(frame, [-0.98, 0.72, -0.47], [0.98, 0.8, 0.48], style.flags, { bevel: 0.014 });
    b.box(frame, [-0.42, 0.8, -0.3], [0.42, 0.86, 0.32], SOOT, { taper: 0.05 });
    for (let i = 0; i < 12; i += 1) flame(kit, frame, (random() - 0.5) * 0.5, 0.85, (random() - 0.5) * 0.32, 0.08 + random() * 0.18, 0.03);
    // The hood gathers the smoke into the wall.
    const from = 1.55;
    for (const side of [-1, 1]) b.beam(frame, [side * 0.78, 0.8, 0.36], [side * 0.78, from, 0.36], 0.035, style.frame);
    for (let y = from, half = 0.86; y < height - 0.02; y += 0.26, half = Math.max(0.34, half - 0.15)) {
      b.box(frame, [-half, y, -0.47], [half, Math.min(height, y + 0.256), Math.max(-0.08, half * 0.95 - 0.38)], shaded(style.stone, 0.5 + (y - from) * 0.4), { skew: 0.008, tint: 0.2, bevel: 0.012 });
    }
    b.turned(frame, 0.62, 0, [[-0.3, 0.05], [-0.1, 0.17], [0.2, 0.19], [0.24, 0.1]], style.cloths[0] ?? style.linen, { sides: 10, axis: 'z', y: 1.02 });
    for (const x of [-0.7, -0.62, -0.54]) b.beam(frame, [x, 0.82, 0.44], [x + 0.03, 0.08 + random() * 0.06, 0.52], 0.008, style.metal);
  }
};

export const anvil: Furniture = {
  id: 'anvil', size: [0.8, 0.6], stands: 'free', front: 0, near: ['forge'],
  draw({ b, style }, frame) {
    b.turned(frame, 0, 0, [[0, 0.25], [0.08, 0.235], [0.5, 0.225], [0.52, 0.2]], style.frame, { sides: 14 });
    b.box(frame, [-0.13, 0.51, -0.1], [0.13, 0.57, 0.1], style.metal, { bevel: 0.01 });
    b.box(frame, [-0.08, 0.57, -0.05], [0.08, 0.67, 0.05], style.metal);
    b.box(frame, [-0.2, 0.67, -0.07], [0.2, 0.79, 0.07], style.metal, { bevel: 0.008, skew: 0.002 });
    b.turned(frame, 0.2, 0, [[0, 0.055], [0.1, 0.045], [0.24, 0.006]], style.metal, { sides: 10, axis: 'x', y: 0.735 });
    b.beam(frame, [-0.17, 0.81, 0.02], [0.12, 0.81, -0.03], 0.012, style.frame);
    b.box(frame, [-0.22, 0.79, -0.03], [-0.14, 0.85, 0.08], style.metal, { bevel: 0.006 });
  }
};

export const firewood: Furniture = {
  id: 'firewood', size: [1.1, 0.42], stands: 'wall', front: 0.3, near: ['hearth', 'forge', 'oven'],
  draw({ b, style, random }, frame) {
    for (const side of [-1, 1]) b.box(frame, [side * 0.52 - 0.03, 0, -0.2], [side * 0.52 + 0.03, 0.86, 0.18], style.frame);
    const split = shaded(style.top, 1.1);
    for (let row = 0; row < 6; row += 1) {
      const count = row === 5 ? 4 : 7 - (row % 2);
      for (let i = 0; i < count; i += 1) {
        const x = (i - (7 - (row % 2) - 1) / 2) * 0.138;
        b.turned(moved(frame, x, 0.065 + row * 0.118, 0, 0), 0, 0, [[-0.19 + random() * 0.02, 0.058], [0.15 + random() * 0.03, 0.062]], random() < 0.35 ? split : style.frame, { sides: random() < 0.4 ? 4 : 7, axis: 'z' });
      }
    }
  }
};

/** Where dough is kneaded: flour on it, and what has risen under a cloth. */
export const doughTable: Furniture = {
  id: 'dough-table', size: [1.8, 0.8], stands: 'wall', front: 0.8, near: ['oven', 'window'],
  draw(kit, frame) {
    const { b, style } = kit;
    legs(kit, frame, 1.7, 0.74, 0.8, 0.1);
    boards(kit, frame, 1.8, 0.8, 0.8, 0.87, style.top, 3);
    b.box(frame, [-0.35, 0.871, -0.22], [0.42, 0.874, 0.3], FLOUR, { skew: 0.05, tint: 0 });
    for (const [x, z] of [[-0.15, 0.02], [0.12, 0.12], [0.22, -0.1]] as const) loaf(kit, frame, x, 0.873, z, FLOUR, 0.085);
    basket(kit, frame, -0.64, 0.87, 0, style.linen, 0.17, 0.1);
    b.turned(frame, 0.5, 0.2, [[-0.02, 0.03], [0.3, 0.03]], style.top, { sides: 8, axis: 'x', y: 0.902 });
    sack(kit, frame, 0.4, 0, style.linen, 0.9);
  }
};

export const coolingRack: Furniture = {
  id: 'cooling-rack', size: [1.4, 0.5], stands: 'wall', front: 0.6, near: ['oven'], tall: true,
  draw(kit, frame) {
    const { b, style, random } = kit;
    const crust = shaded(style.clays[0] ?? style.top, 0.85);
    const bread = { tone: crust.tone, surface: style.linen.surface };
    for (const x of [-0.66, 0.66]) for (const z of [-0.2, 0.2]) b.box(frame, [x - 0.03, 0, z - 0.03], [x + 0.03, 1.72, z + 0.03], style.frame);
    for (const y of [0.3, 0.72, 1.14, 1.56]) {
      for (let z = -0.18; z < 0.2; z += 0.12) b.box(frame, [-0.66, y, z - 0.03], [0.66, y + 0.025, z + 0.03], style.top, { tint: 0.25 });
      for (let x = -0.5; x < 0.55; x += 0.24) if (random() > 0.35) loaf(kit, frame, x, y + 0.025, (random() - 0.5) * 0.08, bread, 0.095 + random() * 0.02);
    }
  }
};
