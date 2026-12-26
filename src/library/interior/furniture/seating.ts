import type { Frame } from '../RoomBuilder';
import { shaded, STRAW } from '../stuff';
import { boards, candle, dish, drape, foldedCloth, jug, legs, loaf, moved, mug, pick, tumbler, type Furniture, type Kit } from './Furniture';

/** A bench whose seat is hollowed a little where people slide along it. */
export function bench(kit: Kit, frame: Frame, length: number): void {
  const { b, style } = kit;
  for (const side of [-1, 1]) {
    const x = side * (length / 2 - 0.16);
    b.box(frame, [x - 0.03, 0, -0.13], [x + 0.03, 0.42, 0.13], style.frame, { taper: 0.01, bevel: 0.004 });
    b.box(frame, [x - 0.045, 0, -0.16], [x + 0.045, 0.05, 0.16], style.frame, { bevel: 0.008 });
  }
  b.box(frame, [-length / 2 + 0.16, 0.18, -0.018], [length / 2 - 0.16, 0.25, 0.018], style.frame);
  // The seat in three strips: the middle one lies a finger lower.
  for (const [z0, z1, y] of [[-0.165, -0.06, 0.466], [-0.06, 0.06, 0.459], [0.06, 0.165, 0.466]] as const) b.box(frame, [-length / 2, 0.42, z0], [length / 2, y, z1], style.top, { tint: 0.1, bevel: z0 > -0.1 && z1 < 0.1 ? 0 : 0.012, skew: 0.002 });
}

/** Rails under a top, and the ends of the tie standing out through the legs. */
function trestle({ b, style }: Kit, frame: Frame, length: number, depth: number, height: number): void {
  for (const side of [-1, 1]) {
    const x = side * (length / 2 - 0.24);
    b.box(frame, [x - 0.045, 0, -depth / 2 + 0.05], [x + 0.045, 0.07, depth / 2 - 0.05], style.frame, { bevel: 0.014 });
    for (const z of [-0.17, 0.17]) b.box(frame, [x - 0.04, 0.07, z - 0.055], [x + 0.04, height - 0.07, z + 0.055], style.frame, { bevel: 0.004 });
    b.box(frame, [x - 0.04, height - 0.09, -depth / 2 + 0.07], [x + 0.04, height, depth / 2 - 0.07], style.frame);
    b.box(frame, [x + side * 0.04, 0.27, -0.032], [x + side * 0.11, 0.37, 0.032], style.top, { bevel: 0.006 });
    b.box(frame, [x + side * 0.062, 0.24, -0.011], [x + side * 0.084, 0.41, 0.011], style.frame);
  }
  b.box(frame, [-length / 2 + 0.24, 0.27, -0.025], [length / 2 - 0.24, 0.37, 0.025], style.frame, { bevel: 0.005 });
}

/** A table of a tavern: company at one end, the other end scrubbed and bare. */
const tavernTable = (length: number, instead?: Furniture): Furniture => ({
  id: 'long-table', size: [length, 1.95], stands: 'free', front: 0, fire: [length / 2 - 0.4, 1.02, 0, 0.22], near: ['hearth', 'window'], ...(instead ? { instead } : {}),
  draw(kit, place) {
    const { style, random } = kit;
    trestle(kit, place, length, 0.8, 0.72);
    boards(kit, place, length, 0.82, 0.72, 0.775, style.top, 4, 0.01);
    // The company sits at the same end, however long it is.
    const frame = moved(place, length / 2 - 1.15, 0, 0);
    candle(kit, frame, 0.75, 0.775, -0.02, 0.1 + random() * 0.06);
    const clay = pick(style.clays, random);
    jug(kit, frame, 0.42, 0.775, 0.1, clay, random() * 6);
    tumbler(kit, frame, 0.6, 0.775, 0.27, style.glass);
    tumbler(kit, frame, 0.95, 0.775, -0.24, style.glass);
    if (random() < 0.6) {
      dish(kit, frame, 0.62, 0.775, -0.24, pick(style.clays, random), 0.1);
      loaf(kit, frame, 0.62, 0.788, -0.24, { tone: shaded(style.pot, 0.6).tone, surface: style.linen.surface }, 0.065);
    }
    for (const side of [-1, 1]) {
      const at = moved(place, 0, 0, side * 0.74, (random() - 0.5) * 0.06);
      bench(kit, at, length - 0.25);
      if (side > 0) foldedCloth(kit, at, 0.42 - length / 2, 0.468, 0, pick(style.cloths, random));
    }
  }
});

export const longTable = tavernTable(2.3, tavernTable(1.45));

/** The table of a household, with a meal half laid. */
export const table: Furniture = {
  id: 'table', size: [1.7, 1.9], stands: 'free', front: 0, fire: [0.3, 1, 0, 0.24], near: ['hearth', 'window'], rug: true,
  draw(kit, frame) {
    const { b, style, random } = kit;
    legs(kit, frame, 1.5, 0.74, 0.72, 0.085);
    for (const z of [-0.29, 0.29]) b.box(frame, [-0.64, 0.6, z - 0.014], [0.64, 0.72, z + 0.014], style.frame);
    for (const x of [-0.67, 0.67]) b.box(frame, [x - 0.014, 0.6, -0.27], [x + 0.014, 0.72, 0.27], style.frame);
    boards(kit, frame, 1.65, 0.82, 0.72, 0.77, style.top, 4, 0.01);
    if (random() < 0.5) drape(kit, moved(frame, -0.42, 0, 0), 0.42, 0.77, 0.82, 0.16, pick(style.cloths, random));
    candle(kit, frame, 0.3, 0.77, 0.04);
    for (const [x, z] of [[0.05, -0.24], [0.6, 0.18]] as const) dish(kit, frame, x, 0.77, z, pick(style.clays, random));
    mug(kit, frame, 0.42, 0.77, 0.26, pick(style.clays, random), random() * 6);
    jug(kit, frame, 0.02, 0.77, 0.08, pick(style.clays, random), random() * 6);
    for (const side of [-1, 1]) bench(kit, moved(frame, 0, 0, side * 0.74, (random() - 0.5) * 0.08), 1.45);
  }
};

export const stool: Furniture = {
  id: 'stool', size: [0.4, 0.4], stands: 'free', front: 0, near: ['hearth', 'desk', 'workbench'],
  draw({ b, style }, frame) {
    for (let i = 0; i < 3; i += 1) {
      const [s, c] = [Math.sin(i * 2.094), Math.cos(i * 2.094)];
      b.beam(frame, [s * 0.17, 0, c * 0.17], [s * 0.1, 0.42, c * 0.1], 0.02, style.frame);
    }
    b.turned(frame, 0, 0, [[0.41, 0.17], [0.425, 0.185], [0.455, 0.185], [0.465, 0.17], [0.46, 0.09]], style.top, { sides: 16 });
  }
};

export const bed: Furniture = {
  id: 'bed', size: [1.15, 2], stands: 'wall', front: 0.35, near: ['away'],
  // Under a slope or in a small room it stands along the wall.
  instead: { id: 'bed', size: [2, 1.15], stands: 'wall', front: 0.2, near: ['away'], draw: (kit, frame) => bed.draw(kit, moved(frame, 0, 0, 0, Math.PI / 2)) },
  draw(kit, frame) {
    const { b, style, random } = kit;
    const dye = pick(style.cloths, random);
    for (const [x, z, tall] of [[-0.53, -0.95, 1.1], [0.53, -0.95, 1.1], [-0.53, 0.95, 0.62], [0.53, 0.95, 0.62]] as const) b.box(frame, [x - 0.04, 0, z - 0.04], [x + 0.04, tall, z + 0.04], style.frame, { bevel: 0.012 });
    for (const x of [-0.54, 0.54]) b.box(frame, [x - 0.02, 0.26, -0.92], [x + 0.02, 0.4, 0.92], style.frame);
    b.box(frame, [-0.5, 0.42, -0.98], [0.5, 1, -0.945], style.top, { tint: 0.2, bevel: 0.008 });
    b.box(frame, [-0.5, 0.3, 0.93], [0.5, 0.56, 0.965], style.top, { bevel: 0.008 });
    b.box(frame, [-0.51, 0.32, -0.92], [0.51, 0.5, 0.92], STRAW, { skew: 0.012, bevel: 0.05 });
    b.box(frame, [-0.36, 0.49, -0.86], [0.36, 0.6, -0.5], style.linen, { skew: 0.015, bevel: 0.05 });
    // The blanket lies on the mattress and falls over its sides, inside nothing.
    const over = random() * 6;
    b.sheet(frame, 10, 9, (u, v) => {
      const across = (u * 2 - 1) * 0.76;
      const past = Math.max(0, Math.abs(across) - 0.575);
      const z = -0.36 + v * 1.27;
      const fold = Math.sin(v * 13 + over) * 0.012;
      return [Math.sign(across) * Math.min(Math.abs(across), 0.575 + Math.abs(fold)), 0.525 - past * 1.1 + Math.sin(u * 9 + v * 5 + over) * 0.008, z];
    }, dye);
    b.box(frame, [-0.565, 0.51, -0.46], [0.565, 0.55, -0.28], style.linen, { skew: 0.008, bevel: 0.015 });
  }
};

/** Two carved ends and a long seat, for a nave. */
export function pew({ b, style }: Kit, frame: Frame, length: number): void {
  for (const side of [-1, 1]) {
    const x = side * (length / 2 - 0.03);
    b.box(frame, [x - 0.03, 0, -0.24], [x + 0.03, 0.98, 0.2], style.frame, { bevel: 0.02, skew: 0.002 });
    b.turned(moved(frame, x, 0, -0.02), 0, 0, [[0.98, 0.035], [1.0, 0.05], [1.05, 0.052], [1.09, 0.02]], style.frame, { sides: 8 });
  }
  b.box(frame, [-length / 2 + 0.05, 0.42, -0.2], [length / 2 - 0.05, 0.46, 0.18], style.top, { bevel: 0.01, skew: 0.002 });
  b.box(frame, [-length / 2 + 0.05, 0.46, -0.24], [length / 2 - 0.05, 0.92, -0.205], style.frame, { skew: 0.003, bevel: 0.008 });
  b.box(frame, [-length / 2 + 0.05, 0.18, -0.02], [length / 2 - 0.05, 0.24, 0.02], style.frame);
}
