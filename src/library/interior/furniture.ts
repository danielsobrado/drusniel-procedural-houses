import type { Frame, Point, RoomBuilder, Tone } from './RoomBuilder';

const OAK: Tone = [0.3, 0.17, 0.085];
const PALE: Tone = [0.4, 0.26, 0.14];
const DARK: Tone = [0.13, 0.075, 0.042];
const STONE: Tone = [0.27, 0.25, 0.22];
const SOOT: Tone = [0.025, 0.021, 0.018];
const IRON: Tone = [0.045, 0.045, 0.05];
const LINEN: Tone = [0.5, 0.45, 0.36];
const WAX: Tone = [0.72, 0.62, 0.42];
const FLAME: Tone = [1, 0.46, 0.12];
/** Madder, woad and weld: plant dyes, never paint-box colours. */
const DYES: readonly Tone[] = [[0.26, 0.07, 0.045], [0.07, 0.1, 0.17], [0.3, 0.2, 0.055], [0.1, 0.14, 0.07]];
const CLAY: readonly Tone[] = [[0.36, 0.17, 0.09], [0.4, 0.33, 0.22], [0.17, 0.2, 0.12]];

export interface Furniture {
  /** Metres along the wall and out from it. */
  readonly size: readonly [width: number, depth: number];
  /** With its back to a wall, or free in the room. */
  readonly stands: 'wall' | 'free';
  /** Clear floor wanted before it. */
  readonly front: number;
  /** Where it gives light from, in its own frame. */
  readonly fire?: readonly [x: number, y: number, z: number, strength: number];
  /** Draws it: x along the wall, z out from the wall, from -depth / 2. */
  draw(b: RoomBuilder, frame: Frame, random: () => number, ceiling: number): void;
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)] as T;

function legs(b: RoomBuilder, frame: Frame, width: number, depth: number, height: number, thick = 0.08): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, z] = [sx * (width / 2 - thick), sz * (depth / 2 - thick)];
      b.box(frame, [x - thick / 2, 0, z - thick / 2], [x + thick / 2, height, z + thick / 2], DARK, { skew: 0.008 });
    }
  }
}

function boards(b: RoomBuilder, frame: Frame, width: number, depth: number, y0: number, y1: number, tone: Tone, count = 3): void {
  for (let i = 0; i < count; i += 1) {
    const [z0, z1] = [-depth / 2 + (depth * i) / count + 0.004, -depth / 2 + (depth * (i + 1)) / count - 0.004];
    b.box(frame, [-width / 2, y0, z0], [width / 2, y1, z1], tone, { tint: 0.3 });
  }
}

function candle(b: RoomBuilder, frame: Frame, x: number, y: number, z: number): void {
  b.turned(frame, x, z, [[y, 0.05], [y + 0.015, 0.055], [y + 0.02, 0.02]], IRON, { sides: 8 });
  b.turned(frame, x, z, [[y + 0.02, 0.019], [y + 0.16, 0.017]], WAX, { sides: 6 });
  b.turned(frame, x, z, [[y + 0.165, 0.004], [y + 0.185, 0.012], [y + 0.23, 0.001]], FLAME, { sides: 6, glow: true });
}

function pots(b: RoomBuilder, frame: Frame, y: number, z: number, width: number, random: () => number): void {
  for (let x = -width / 2 + 0.12; x < width / 2 - 0.1; x += 0.16 + random() * 0.16) {
    if (random() < 0.25) continue;
    const [r, h] = [0.045 + random() * 0.035, 0.1 + random() * 0.12];
    b.turned(frame, x, z + (random() - 0.5) * 0.05, [[y, r * 0.7], [y + h * 0.45, r], [y + h * 0.85, r * 0.6], [y + h, r * 0.7]], pick(CLAY, random), { sides: 8 });
  }
}

const hearth: Furniture = {
  size: [1.7, 0.62],
  stands: 'wall',
  front: 0.9,
  fire: [0, 0.4, 0.05, 1],
  draw(b, frame, random, ceiling) {
    const back = -0.31;
    for (const side of [-1, 1]) {
      for (let y = 0, course = 0; y < 1.05; course += 1) {
        const top = Math.min(1.05, y + 0.2 + random() * 0.1);
        const wide = 0.32 + random() * 0.07;
        b.box(frame, side < 0 ? [-0.52 - wide, y, back] : [0.52, y, back], side < 0 ? [-0.52, top - 0.008, 0.24 + random() * 0.04] : [0.52 + wide, top - 0.008, 0.24 + random() * 0.04], STONE, { skew: 0.012, tint: 0.4 });
        y = top;
      }
    }
    for (const [from, to] of [[-0.93, -0.3], [-0.29, 0.33], [0.34, 0.92]] as const) b.box(frame, [from, 1.05, back], [to, 1.27, 0.3], STONE, { skew: 0.012, tint: 0.35 });
    b.box(frame, [-0.52, 0, back], [0.52, 1.05, back + 0.05], SOOT);
    b.box(frame, [-0.86, 0, 0.1], [0.86, 0.06, 0.62], STONE, { skew: 0.015 });
    for (let y = 1.27, course = 0; y < ceiling - 0.02; course += 1) {
      const top = Math.min(ceiling, y + 0.3 + random() * 0.12);
      const half = Math.max(0.42, 0.74 - course * 0.09);
      const seam = (random() - 0.5) * half;
      b.box(frame, [-half, y, back], [seam - 0.006, top - 0.008, 0.16 - course * 0.02], STONE, { skew: 0.012, tint: 0.35 });
      b.box(frame, [seam + 0.006, y, back], [half, top - 0.008, 0.16 - course * 0.02], STONE, { skew: 0.012, tint: 0.35 });
      y = top;
    }
    for (const [x, z, turn] of [[-0.05, -0.02, 0.3], [0.08, 0.05, -0.4], [0, 0.02, 1.4]] as const) {
      b.box({ ...frame, yaw: frame.yaw }, [x - 0.27, 0.07 + Math.abs(turn) * 0.05, z - 0.05], [x + 0.27, 0.16 + Math.abs(turn) * 0.05, z + 0.05], DARK, { skew: 0.03 });
    }
    for (let i = 0; i < 7; i += 1) {
      const [x, z, tall] = [(random() - 0.5) * 0.42, (random() - 0.5) * 0.14, 0.14 + random() * 0.24];
      b.turned(frame, x, z, [[0.14, 0.05], [0.16 + tall * 0.35, 0.06], [0.16 + tall * 0.75, 0.028], [0.16 + tall, 0.002]], FLAME, { sides: 6, glow: true });
    }
  }
};

const bed: Furniture = {
  size: [1.15, 2],
  stands: 'wall',
  front: 0.35,
  draw(b, frame, random) {
    const dye = pick(DYES, random);
    legs(b, frame, 1.12, 1.96, 0.55, 0.1);
    b.box(frame, [-0.55, 0.22, -0.98], [0.55, 0.36, 0.98], OAK);
    b.box(frame, [-0.55, 0.36, -0.99], [0.55, 1.05, -0.92], OAK, { tint: 0.3 });
    b.box(frame, [-0.5, 0.36, -0.9], [0.5, 0.5, 0.93], LINEN, { skew: 0.015, taper: 0.03 });
    b.box(frame, [-0.38, 0.5, -0.86], [0.38, 0.6, -0.5], LINEN, { skew: 0.02, taper: 0.06 });
    b.box(frame, [-0.54, 0.44, -0.42], [0.54, 0.54, 0.96], dye, { skew: 0.02, taper: 0.03 });
    b.box(frame, [-0.55, 0.49, -0.48], [0.55, 0.565, -0.3], LINEN, { skew: 0.015 });
  }
};

const table: Furniture = {
  size: [1.7, 1.9],
  stands: 'free',
  front: 0,
  fire: [0.3, 1, 0, 0.24],
  draw(b, frame, random) {
    legs(b, frame, 1.45, 0.72, 0.72, 0.09);
    boards(b, frame, 1.65, 0.82, 0.72, 0.78, PALE, 4);
    b.box(frame, [-0.6, 0.16, -0.035], [0.6, 0.23, 0.035], DARK);
    candle(b, frame, 0.3, 0.78, 0.04);
    for (const [x, z] of [[-0.45, 0.18], [0.02, -0.2], [0.58, 0.16]] as const) b.turned(frame, x, z, [[0.78, 0.05], [0.8, 0.09], [0.805, 0.05]], pick(CLAY, random), { sides: 10 });
    b.turned(frame, -0.2, 0.05, [[0.78, 0.06], [0.88, 0.085], [0.99, 0.045], [1.03, 0.055]], pick(CLAY, random));
    for (const side of [-1, 1]) {
      const bench: Frame = { ...frame, x: frame.x + Math.sin(frame.yaw) * side * 0.74, z: frame.z + Math.cos(frame.yaw) * side * 0.74, yaw: frame.yaw + (random() - 0.5) * 0.1 };
      legs(b, bench, 1.3, 0.28, 0.42, 0.06);
      boards(b, bench, 1.45, 0.32, 0.42, 0.47, OAK, 2);
    }
  }
};

const shelf: Furniture = {
  size: [1.3, 0.36],
  stands: 'wall',
  front: 0.6,
  draw(b, frame, random) {
    for (const side of [-1, 1]) b.box(frame, [side * 0.63 - 0.025, 0, -0.17], [side * 0.63 + 0.025, 1.85, 0.16], DARK);
    for (const y of [0.12, 0.58, 1.04, 1.5]) {
      b.box(frame, [-0.61, y, -0.17], [0.61, y + 0.035, 0.15], OAK);
      pots(b, frame, y + 0.035, 0, 1.15, random);
    }
    b.box(frame, [-0.68, 1.85, -0.18], [0.68, 1.9, 0.18], OAK);
  }
};

const chest: Furniture = {
  size: [0.95, 0.5],
  stands: 'wall',
  front: 0.5,
  draw(b, frame) {
    b.box(frame, [-0.45, 0.04, -0.23], [0.45, 0.42, 0.22], OAK);
    b.box(frame, [-0.47, 0.42, -0.24], [0.47, 0.56, 0.24], OAK, { taper: 0.05 });
    for (const x of [-0.3, 0.3]) b.box(frame, [x - 0.025, 0.03, -0.235], [x + 0.025, 0.565, 0.235], IRON);
    b.box(frame, [-0.05, 0.32, 0.215], [0.05, 0.45, 0.25], IRON);
  }
};

const barrels: Furniture = {
  size: [1.2, 0.62],
  stands: 'wall',
  front: 0.3,
  draw(b, frame, random) {
    for (const x of [-0.3, 0.3]) {
      const [r, h] = [0.25 + random() * 0.03, 0.78 + random() * 0.12];
      b.turned(frame, x, 0, [[0, r * 0.86], [h * 0.25, r * 0.98], [h * 0.5, r * 1.03], [h * 0.75, r * 0.98], [h, r * 0.86], [h, r * 0.78], [h - 0.03, r * 0.77]], OAK, { sides: 14 });
      for (const y of [0.1, 0.3, 0.68, 0.88]) b.turned(frame, x, 0, [[h * y, r * 1.035], [h * y + 0.045, r * 1.04]], IRON, { sides: 14 });
    }
  }
};

const crates: Furniture = {
  size: [1, 0.6],
  stands: 'wall',
  front: 0.3,
  draw(b, frame, random) {
    const crate = (x: number, y: number, size: number): void => {
      b.box({ ...frame, yaw: frame.yaw + (random() - 0.5) * 0.14 }, [x - size / 2, y, -size / 2], [x + size / 2, y + size, size / 2], PALE, { tint: 0.4 });
      for (const edge of [0.03, size - 0.1]) b.box(frame, [x - size / 2 - 0.015, y + edge, -size / 2 - 0.015], [x + size / 2 + 0.015, y + edge + 0.07, size / 2 + 0.015], OAK);
    };
    crate(-0.24, 0, 0.46);
    crate(0.26, 0, 0.42);
    crate(-0.12, 0.47, 0.36);
  }
};

const workbench: Furniture = {
  size: [1.8, 0.7],
  stands: 'wall',
  front: 0.7,
  fire: [-0.6, 1.1, 0, 0.22],
  draw(b, frame, random) {
    legs(b, frame, 1.7, 0.62, 0.84, 0.11);
    boards(b, frame, 1.8, 0.68, 0.84, 0.92, PALE, 3);
    b.box(frame, [-0.8, 0.22, -0.28], [0.8, 0.26, 0.28], OAK);
    candle(b, frame, -0.6, 0.92, -0.12);
    b.box(frame, [0.1, 0.92, -0.2], [0.5, 1.06, 0.06], OAK);
    pots(b, frame, 0.26, 0, 1.4, random);
  }
};

const stool: Furniture = {
  size: [0.4, 0.4],
  stands: 'free',
  front: 0,
  draw(b, frame) {
    legs(b, frame, 0.34, 0.34, 0.42, 0.05);
    b.turned(frame, 0, 0, [[0.42, 0.19], [0.47, 0.2], [0.475, 0.17]], OAK, { sides: 12 });
  }
};

/** What a room gets, dearest first; it takes as much of the list as fits. */
export const FURNISHINGS = {
  home: [hearth, table, bed, shelf, chest, barrels, workbench, crates, shelf, stool],
  hall: [hearth, table, table, table, shelf, barrels, barrels, table, chest, workbench, crates, shelf],
  store: [workbench, barrels, crates, shelf, crates, barrels, shelf, chest],
  guard: [table, chest, barrels, crates, bed, shelf]
} as const satisfies Readonly<Record<string, readonly Furniture[]>>;

export type Furnishing = keyof typeof FURNISHINGS;

/** A woven rug, lying a little crooked. */
export function drawRug(b: RoomBuilder, frame: Frame, width: number, depth: number, random: () => number): void {
  const [ground, trim] = [pick(DYES, random), pick(DYES, random)];
  const top: Point = [0, 0.014, 0];
  b.box(frame, [-width / 2, 0.002, -depth / 2], [width / 2, top[1], depth / 2], ground, { skew: 0.02 });
  for (const side of [-1, 1]) {
    b.box(frame, [side * (width / 2 - 0.16) - 0.05, 0.004, -depth / 2 + 0.05], [side * (width / 2 - 0.16) + 0.05, 0.018, depth / 2 - 0.05], trim, { skew: 0.012 });
  }
}
