import type { Frame } from '../RoomBuilder';
import { shaded, STRAW } from '../stuff';
import { boards, candle, legs, moved, pick, tumbler, type Furniture, type Kit } from './Furniture';

/** Books of all heights, some leaning, some gone. */
function books({ b, style, random }: Kit, frame: Frame, y: number, width: number): void {
  for (let x = -width / 2 + 0.03; x < width / 2 - 0.06;) {
    const thick = 0.025 + random() * 0.035;
    if (random() < 0.14) {
      x += 0.08 + random() * 0.14;
      continue;
    }
    const tall = 0.2 + random() * 0.1;
    b.box(frame, [x, y, -0.13], [x + thick, y + tall, 0.02 + random() * 0.05], shaded(pick(style.cloths, random), 0.75), { skew: 0.002, tint: 0.3, bevel: 0.003 });
    x += thick + 0.002;
  }
}

export const bookcase: Furniture = {
  id: 'bookcase', size: [1.5, 0.36], stands: 'wall', front: 0.7, near: ['desk'], tall: true,
  draw(kit, frame) {
    const { b, style, height } = kit;
    const top = Math.min(2.15, height - 0.15);
    for (const side of [-1, 1]) b.box(frame, [side * 0.73 - 0.022, 0, -0.17], [side * 0.73 + 0.022, top, 0.15], style.frame);
    b.box(frame, [-0.71, 0.08, -0.175], [0.71, top, -0.16], shaded(style.frame, 0.6));
    for (let y = 0.1; y + 0.36 < top; y += 0.385) {
      b.box(frame, [-0.71, y, -0.16], [0.71, y + 0.026, 0.14], style.top, { bevel: 0.004 });
      books(kit, frame, y + 0.026, 1.4);
    }
    b.box(frame, [-0.79, top, -0.18], [0.79, top + 0.06, 0.18], style.frame, { bevel: 0.02 });
  }
};

export const desk: Furniture = {
  id: 'desk', size: [1.5, 1.35], stands: 'wall', front: 0.4, fire: [-0.55, 1.08, -0.35, 0.26], near: ['window'],
  draw(kit, frame) {
    const { b, style } = kit;
    const at = moved(frame, 0, 0, -0.3);
    legs(kit, at, 1.42, 0.66, 0.74, 0.07);
    b.box(at, [-0.68, 0.6, -0.29], [0.68, 0.74, 0.27], style.frame, { bevel: 0.004 });
    for (const x of [-0.34, 0.34]) {
      b.box(at, [x - 0.27, 0.615, 0.268], [x + 0.27, 0.725, 0.285], style.top, { bevel: 0.006 });
      b.turned(at, x, 0.285, [[0, 0.012], [0.02, 0.016], [0.026, 0.006]], style.metal, { sides: 8, axis: 'z', y: 0.67 });
    }
    boards(kit, at, 1.5, 0.7, 0.74, 0.78, style.top, 3);
    candle(kit, at, -0.55, 0.78, -0.05, 0.12);
    b.box(at, [-0.2, 0.78, -0.14], [0.03, 0.795, 0.17], style.linen, { skew: 0.004, tint: 0.05 });
    b.box(at, [0.034, 0.78, -0.14], [0.26, 0.795, 0.17], style.linen, { skew: 0.004, tint: 0.05 });
    b.turned(at, 0.42, -0.08, [[0.78, 0.034], [0.8, 0.038], [0.83, 0.02], [0.84, 0.024], [0.84, 0.014]], style.glass, { sides: 10 });
    b.beam(at, [0.42, 0.83, -0.08], [0.5, 1.0, -0.12], 0.004, style.linen);
    for (let i = 0; i < 3; i += 1) b.turned(moved(at, 0.58, 0.78 + (i === 2 ? 0.045 : 0), -0.18 + i * 0.05 - (i === 2 ? 0.075 : 0)), 0, 0, [[-0.13, 0.024], [0.13, 0.024]], style.linen, { sides: 8, axis: 'x', y: 0.024 });
    // The chair is pushed back, as somebody left it.
    const chair = moved(frame, 0.05, 0, 0.34, 0.3);
    legs(kit, chair, 0.46, 0.46, 0.44, 0.045);
    b.box(chair, [-0.23, 0.44, -0.23], [0.23, 0.47, 0.23], style.top, { bevel: 0.012 });
    for (const x of [-0.2, 0.2]) b.box(chair, [x - 0.02, 0.47, 0.19], [x + 0.02, 0.98, 0.225], style.frame, { bevel: 0.008 });
    for (const y of [0.62, 0.84]) b.box(chair, [-0.19, y, 0.2], [0.19, y + 0.09, 0.216], style.top, { bevel: 0.006 });
  }
};

/** A net hung up to be mended, one end pulled tight, floats along its rope. */
export const net: Furniture = {
  id: 'net', size: [1.9, 0.5], stands: 'wall', front: 0.7, near: ['window'],
  draw({ b, style, random, height }, frame) {
    const top = Math.min(2.05, height - 0.2);
    const rope = shaded(STRAW, 0.75);
    b.beam(frame, [-0.95, top, -0.2], [0.95, top, -0.2], 0.028, style.frame);
    for (const x of [-0.92, 0.92]) b.beam(frame, [x, 0, -0.2], [x, top + 0.08, -0.2], 0.03, style.frame);
    const phase = random() * 6;
    const at = (u: number, v: number): readonly [number, number, number] => {
      const sag = Math.sin(u * Math.PI) * 0.16;
      return [(u - 0.5) * 1.74 * (1 - v * 0.16) + v * 0.16, top - 0.05 - v * (top - 0.42) - sag * v * 0.6, -0.17 + v * 0.3 + Math.sin(u * 8 + phase) * 0.035 * v];
    };
    const [wide, tall] = [13, 11];
    for (let i = 0; i < wide; i += 1) {
      for (let k = 0; k < tall; k += 1) {
        // Knots stand at every other place, so that the meshes are lozenges; one was torn.
        if ((i + k) % 2 !== 0 || (Math.abs(i - 8) < 2 && Math.abs(k - 5) < 2)) continue;
        const here = at(i / wide, k / tall);
        if (i + 1 <= wide) b.beam(frame, here, at((i + 1) / wide, (k + 1) / tall), 0.0045, rope);
        if (i > 0) b.beam(frame, here, at((i - 1) / wide, (k + 1) / tall), 0.0045, rope);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      const [x, y, z] = at((i + 0.5) / 8, 0);
      b.turned(moved(frame, x, y + 0.02, z + 0.02), 0, 0, [[-0.03, 0.02], [0, 0.034], [0.03, 0.02]], style.top, { sides: 8 });
    }
    b.box(frame, [0.5, 0, 0], [0.86, 0.38, 0.22], style.top, { bevel: 0.01 });
  }
};

export const weapons: Furniture = {
  id: 'weapons', size: [1.4, 0.36], stands: 'wall', front: 0.7, near: ['door'], tall: true,
  draw({ b, style, random }, frame) {
    b.box(frame, [-0.7, 0, -0.17], [0.7, 0.12, 0.17], style.frame, { bevel: 0.01 });
    for (const x of [-0.66, 0.66]) b.box(frame, [x - 0.03, 0.12, -0.16], [x + 0.03, 1.3, -0.1], style.frame);
    b.box(frame, [-0.7, 1.1, -0.16], [0.7, 1.18, -0.02], style.frame, { bevel: 0.008 });
    for (let x = -0.5; x < 0.55; x += 0.2) {
      if (random() < 0.2) continue;
      const lean = (random() - 0.5) * 0.04;
      b.beam(frame, [x, 0.12, 0.05], [x + lean, 1.95, -0.09], 0.014, style.top);
      b.beam(frame, [x + lean, 1.94, -0.089], [x + lean * 1.1, 2.13, -0.102], 0.017, style.metal);
    }
  }
};

/** The far end of a nave: a step, a table of stone under a cloth, and two tall lights. */
export function sanctuary(kit: Kit, frame: Frame, width: number): void {
  const { b, style } = kit;
  const half = Math.min(2.2, width / 2 - 0.3);
  b.box(frame, [-half, 0, -1.1], [half, 0.14, 0.75], style.flags, { bevel: 0.02, skew: 0.004 });
  for (const x of [-0.62, 0.62]) b.box(frame, [x - 0.14, 0.14, -0.5], [x + 0.14, 0.98, 0.1], style.stone, { bevel: 0.02 });
  b.box(frame, [-1, 0.98, -0.62], [1, 1.1, 0.22], style.stone, { bevel: 0.022, skew: 0.004 });
  const cloth = style.cloths[0] ?? style.linen;
  b.sheet(frame, 6, 9, (u, v) => {
    const along = v * 1.5 - 0.42;
    const past = Math.max(0, along - 0.432);
    return [(u - 0.5) * 0.7, 1.106 - past, Math.min(along - 0.2, 0.232)];
  }, cloth);
  b.box(frame, [-0.17, 1.107, -0.3], [0.17, 1.15, -0.06], style.linen, { bevel: 0.01 });
  for (const x of [-0.75, 0.75]) candle(kit, frame, x, 1.1, -0.2, 0.26);
}

export function lectern({ b, style }: Kit, frame: Frame): void {
  b.box(frame, [-0.2, 0, -0.2], [0.2, 0.07, 0.2], style.frame, { bevel: 0.02 });
  b.turned(frame, 0, 0, [[0.07, 0.07], [0.12, 0.045], [0.55, 0.04], [0.6, 0.065], [0.65, 0.04], [1.02, 0.045]], style.frame, { sides: 10 });
  b.quad([[-1, 1.02, 1], [1, 1.02, 1], [1, 1.2, -1], [-1, 1.2, -1]].map(([x, y, z]) => {
    const at = moved(frame, x! * 0.24, y!, z! * 0.17);
    return [at.x, at.y, at.z] as const;
  }) as never, style.top);
  b.box(frame, [-0.24, 1, -0.17], [0.24, 1.02, 0.17], style.top, { bevel: 0.004 });
}

/** A tall iron light on three feet. */
export function floorLight(kit: Kit, frame: Frame): void {
  const { b, style } = kit;
  for (let i = 0; i < 3; i += 1) b.beam(frame, [0, 0.14, 0], [Math.sin(i * 2.094) * 0.2, 0.01, Math.cos(i * 2.094) * 0.2], 0.011, style.metal);
  b.turned(frame, 0, 0, [[0.1, 0.02], [0.7, 0.014], [0.74, 0.032], [0.78, 0.014], [1.3, 0.014]], style.metal, { sides: 8 });
  candle(kit, frame, 0, 1.3, 0, 0.24);
}

/** Bottles for whoever is ill. */
export const washstand: Furniture = {
  id: 'washstand', size: [0.7, 0.45], stands: 'wall', front: 0.5, near: ['window', 'bed'],
  draw(kit, frame) {
    const { b, style, random } = kit;
    legs(kit, frame, 0.66, 0.42, 0.76, 0.05);
    boards(kit, frame, 0.7, 0.45, 0.76, 0.79, style.top, 2);
    b.turned(frame, -0.1, 0, [[0.79, 0.09], [0.82, 0.15], [0.87, 0.175], [0.875, 0.165], [0.81, 0.09]], pick(style.clays, random), { sides: 16 });
    tumbler(kit, frame, 0.22, 0.79, 0.05, style.glass);
  }
};
