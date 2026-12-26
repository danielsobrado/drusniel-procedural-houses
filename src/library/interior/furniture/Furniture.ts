import type { RoomStyle } from '../interiorConfig';
import type { Frame, Point, RoomBuilder } from '../RoomBuilder';
import { FLAMES, WAX, type Stuff } from '../stuff';

/** What a piece is drawn with. */
export interface Kit {
  readonly b: RoomBuilder;
  readonly style: RoomStyle;
  readonly random: () => number;
  /** Metres from floor to ceiling. */
  readonly height: number;
}

export interface Furniture {
  readonly id: string;
  /** Metres along the wall and out from it. */
  readonly size: readonly [width: number, depth: number];
  /** With its back to a wall, or free in the room. */
  readonly stands: 'wall' | 'free';
  /** Clear floor wanted before it. */
  readonly front: number;
  /** Where it gives light from, in its own frame. */
  readonly fire?: readonly [x: number, y: number, z: number, strength: number];
  /** What it is better off beside: a flue, a window, a door, away from the door, or another piece by its id. */
  readonly near?: readonly string[];
  /** Hides a window it stands before. */
  readonly tall?: boolean;
  /** What a room gets that has no place for it: counted as the same thing. */
  readonly instead?: Furniture;
  /** Has a woven rug under it. */
  readonly rug?: boolean;
  /** Draws it: x along the wall, z out from the wall, from -depth / 2. */
  draw(kit: Kit, frame: Frame): void;
}

export const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)] as T;

/** The same place moved in its own directions, and turned a little. */
export function moved(frame: Frame, x: number, y: number, z: number, turn = 0): Frame {
  const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
  return { x: frame.x + x * cos + z * sin, y: frame.y + y, z: frame.z - x * sin + z * cos, yaw: frame.yaw + turn };
}

export function legs({ b, style }: Kit, frame: Frame, width: number, depth: number, height: number, thick = 0.08): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, z] = [sx * (width / 2 - thick), sz * (depth / 2 - thick)];
      b.box(frame, [x - thick / 2, 0, z - thick / 2], [x + thick / 2, height, z + thick / 2], style.frame, { skew: 0.006 });
    }
  }
}

/** Boards side by side, their edges rounded by hands. */
export function boards({ b, random }: Kit, frame: Frame, width: number, depth: number, y0: number, y1: number, of: Stuff, count = 3, bevel = 0.008): void {
  for (let i = 0; i < count; i += 1) {
    const [z0, z1] = [-depth / 2 + (depth * i) / count + 0.002, -depth / 2 + (depth * (i + 1)) / count - 0.002];
    const longer = (random() - 0.5) * 0.02;
    b.box(frame, [-width / 2 - longer, y0, z0], [width / 2 + longer, y1, z1], of, { tint: 0.22, bevel, skew: 0.0025 });
  }
}

export function flame({ b }: Kit, frame: Frame, x: number, y: number, z: number, tall: number, wide: number): void {
  const [heart, tongue, tip] = FLAMES;
  b.turned(frame, x, z, [[y, wide * 0.55], [y + tall * 0.18, wide], [y + tall * 0.42, wide * 0.72]], heart, { sides: 6, glow: true });
  b.turned(frame, x, z, [[y + tall * 0.42, wide * 0.72], [y + tall * 0.68, wide * 0.4]], tongue, { sides: 6, glow: true });
  b.turned(frame, x, z, [[y + tall * 0.68, wide * 0.4], [y + tall, 0.001]], tip, { sides: 6, glow: true });
}

export function candle(kit: Kit, frame: Frame, x: number, y: number, z: number, tall = 0.14): void {
  const { b, style } = kit;
  b.turned(frame, x, z, [[y, 0.05], [y + 0.012, 0.058], [y + 0.016, 0.05], [y + 0.01, 0.022]], style.metal, { sides: 10 });
  b.turned(frame, x, z, [[y + 0.01, 0.021], [y + tall * 0.6, 0.018], [y + tall, 0.017]], WAX, { sides: 8 });
  flame(kit, frame, x, y + tall + 0.004, z, 0.07, 0.011);
}

/** A mug: a lip, a hollow, and a handle to take it by. */
export function mug({ b }: Kit, frame: Frame, x: number, y: number, z: number, of: Stuff, turn = 0): void {
  b.turned(frame, x, z, [[y, 0.034], [y + 0.02, 0.041], [y + 0.1, 0.038], [y + 0.104, 0.034], [y + 0.02, 0.031]], of, { sides: 12 });
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const at = (out: number, up: number): Point => [x + s * out, y + up, z + c * out];
  b.beam(frame, at(0.037, 0.085), at(0.064, 0.074), 0.006, of);
  b.beam(frame, at(0.064, 0.078), at(0.064, 0.036), 0.006, of);
  b.beam(frame, at(0.064, 0.04), at(0.037, 0.028), 0.006, of);
}

export function tumbler({ b }: Kit, frame: Frame, x: number, y: number, z: number, of: Stuff): void {
  b.turned(frame, x, z, [[y, 0.03], [y + 0.13, 0.042], [y + 0.132, 0.037], [y + 0.022, 0.026]], of, { sides: 12 });
}

export function jug({ b }: Kit, frame: Frame, x: number, y: number, z: number, of: Stuff, turn = 0): void {
  b.turned(frame, x, z, [[y, 0.052], [y + 0.05, 0.082], [y + 0.12, 0.084], [y + 0.19, 0.05], [y + 0.235, 0.055], [y + 0.238, 0.046], [y + 0.17, 0.04]], of, { sides: 14 });
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const at = (out: number, up: number): Point => [x + s * out, y + up, z + c * out];
  b.beam(frame, at(0.05, 0.22), at(0.112, 0.2), 0.009, of);
  b.beam(frame, at(0.112, 0.206), at(0.114, 0.13), 0.009, of);
  b.beam(frame, at(0.114, 0.136), at(0.078, 0.08), 0.009, of);
}

/** A dish with a rim. */
export function dish({ b }: Kit, frame: Frame, x: number, y: number, z: number, of: Stuff, radius = 0.1): void {
  b.turned(frame, x, z, [[y, radius * 0.55], [y + 0.022, radius], [y + 0.026, radius * 0.95], [y + 0.01, radius * 0.55]], of, { sides: 14 });
}

export function loaf({ b, random }: Kit, frame: Frame, x: number, y: number, z: number, crust: Stuff, size = 0.1): void {
  b.turned(moved(frame, x, y, z), 0, 0, [[0, size * 0.8], [size * 0.25, size], [size * 0.6, size * 0.85], [size * 0.85, size * 0.4]], crust, { sides: 9 + Math.floor(random() * 3) });
}

/** A cloth that lies over a board: flat on top, hanging down on both sides, never through the wood. */
export function drape({ b, random }: Kit, frame: Frame, width: number, top: number, depth: number, hang: number, of: Stuff): void {
  const phase = random() * 6;
  const reach = depth / 2 + 0.008;
  const whole = reach + hang;
  b.sheet(frame, 9, 10, (u, v) => {
    const along = (v * 2 - 1) * whole;
    const over = Math.max(0, Math.abs(along) - reach);
    const fold = Math.sin(u * 17 + phase) * 0.011 * Math.min(1, over * 8);
    const side = Math.sign(along);
    return [(u - 0.5) * width * (1 - over * 0.12), top + 0.006 - over, side * (Math.min(Math.abs(along), reach) + Math.abs(fold) * (over > 0 ? 1 : 0))];
  }, of);
}

/** Folded once and once more, and put down by hand. */
export function foldedCloth({ b, random }: Kit, frame: Frame, x: number, y: number, z: number, of: Stuff): void {
  const at = moved(frame, x, y, z, (random() - 0.5) * 0.5);
  for (let layer = 0; layer < 3; layer += 1) b.box(at, [-0.15 + layer * 0.006, layer * 0.016, -0.11], [0.15 - layer * 0.004, layer * 0.016 + 0.017, 0.11 - layer * 0.007], of, { bevel: 0.006, skew: 0.004, tint: 0.1 });
}

export function sack({ b, random }: Kit, frame: Frame, x: number, z: number, of: Stuff, size = 1): void {
  const at = moved(frame, x, 0, z, random() * 6);
  const lean = 0.9 + random() * 0.2;
  b.turned(at, 0, 0, [[0, 0.17 * size], [0.08 * size, 0.215 * size], [0.26 * size * lean, 0.2 * size], [0.4 * size, 0.12 * size], [0.44 * size, 0.045 * size], [0.5 * size, 0.075 * size]], of, { sides: 9 });
}

export function basket({ b }: Kit, frame: Frame, x: number, y: number, z: number, of: Stuff, radius = 0.2, tall = 0.18): void {
  b.turned(frame, x, z, [[y, radius * 0.78], [y + tall * 0.5, radius * 0.95], [y + tall, radius], [y + tall + 0.012, radius * 1.05], [y + tall + 0.012, radius * 0.92], [y + tall * 0.55, radius * 0.86]], of, { sides: 14 });
}

/** Bent iron: a hook under a peg or a rail. */
export function hook({ b, style }: Kit, frame: Frame, x: number, y: number, z: number, length = 0.1): void {
  b.beam(frame, [x, y, z], [x, y - length, z], 0.006, style.metal);
  b.beam(frame, [x, y - length, z], [x + 0.03, y - length - 0.012, z], 0.006, style.metal);
  b.beam(frame, [x + 0.03, y - length - 0.014, z], [x + 0.036, y - length + 0.022, z], 0.006, style.metal);
}
