import type { OpenPart } from '../meshPieces';
import { stuff, type Stuff, type Tone } from './stuff';

export type Point = readonly [number, number, number];

/** Where a piece of furniture stands: its middle on the floor, and which way it faces. */
export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface BoxOptions {
  /** Metres each corner may be off. */
  readonly skew?: number;
  /** Metres the top is smaller on every side. */
  readonly taper?: number;
  /** How unlike its neighbours it may be in tone. */
  readonly tint?: number;
  readonly glow?: boolean;
  /** Of a board in a floor nobody sees more than one side. */
  readonly only?: 'top' | 'bottom';
  /** Metres its upper edges are rounded off. */
  readonly bevel?: number;
}

export interface TurnedOptions {
  readonly sides?: number;
  readonly glow?: boolean;
  /** Which way it points: a cask lies along x or z. */
  readonly axis?: 'x' | 'y' | 'z';
  /** Height of the axis of a lying one. */
  readonly y?: number;
}

/** Corners of each side of a box, counted so that it faces out: front, right, back, left, top, bottom. */
const FACES = [[4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3], [7, 6, 5, 4], [0, 1, 2, 3]] as const;
type Pair = readonly [number, number];
/** From this many sides a turned thing is round, below it is split or hewn. */
const ROUND = 8;
/** The cosine between two rings up to which an outline runs on. */
const SOFT = 0.6;
const SURFACE = 4;
/** The byte of the wood grain, and what a cut across it looks like. */
const GRAIN = 0;
const END = stuff([1, 1, 1], 'end').surface;

/** Collects everything inside a house in one buffer. What burns is told apart, because it gives light. */
export class RoomBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly surfaces: number[] = [];
  private readonly indices: number[] = [];
  private readonly glowing: boolean[] = [];

  public constructor(public random: () => number) {}

  public get empty(): boolean {
    return this.indices.length === 0;
  }

  /** Which vertices are flame. */
  public get flames(): readonly boolean[] {
    return this.glowing;
  }

  /** A box in a frame: from `low` to `high`, a little askew and unlike its neighbour in tone, as handmade things are. */
  public box(frame: Frame, low: Point, high: Point, of: Stuff, { skew = 0.006, taper = 0, tint = 0.16, glow = false, only, bevel = 0 }: BoxOptions = {}): void {
    const shade = 1 - tint / 2 + this.random() * tint;
    const off = (): number => (this.random() - 0.5) * 2 * skew;
    const local = [[0, 0], [1, 0], [1, 1], [0, 1]].flatMap(([a, b]) => [0, 1].map((c): Point => {
      const inset = c === 1 ? taper : 0;
      return [(a ? high[0] - inset : low[0] + inset) + off(), (c ? high[1] : low[1]) + off() * 0.5, (b ? high[2] - inset : low[2] + inset) + off()];
    }));
    const ring = [0, 2, 4, 6, 1, 3, 5, 7].map((index) => local[index] as Point);
    const tone = shade === 1 ? of : { tone: of.tone.map((channel) => channel * shade) as unknown as Tone, surface: of.surface };
    const put = ([x, y, z]: Point): Point => this.place(frame, x, y, z);
    const [w, h, d] = [high[0] - low[0], high[1] - low[1], high[2] - low[2]];
    const cut = this.endGrain(tone, Math.min(w, h, d) > 0.03);
    // Wood shows its rings where it is cut across, at the two ends of its length.
    const ends = w >= h && w >= d ? [1, 3] : h >= d ? [4, 5] : [0, 2];
    const kind = (face: number): Stuff => (ends.includes(face) ? cut : tone);
    if (only) {
      const face = only === 'top' ? 4 : 5;
      this.quad(FACES[face].map((index) => put(ring[index] as Point)) as unknown as [Point, Point, Point, Point], tone, glow);
      return;
    }
    if (bevel <= 0) {
      FACES.forEach((face, index) => this.quad(face.map((corner) => put(ring[corner] as Point)) as unknown as [Point, Point, Point, Point], kind(index), glow));
      return;
    }
    const sides = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
    const upper = ring.slice(4);
    const edge = upper.map(([x, y, z]) => put([x, y - bevel, z]));
    const top = upper.map(([x, y, z], index) => put([x + (sides[index] as readonly number[])[0]! * bevel, y, z + (sides[index] as readonly number[])[1]! * bevel]));
    const foot = ring.slice(0, 4).map(put);
    for (let side = 0; side < 4; side += 1) {
      const next = (side + 1) % 4;
      this.quad([edge[side], edge[next], foot[next], foot[side]] as [Point, Point, Point, Point], kind(side), glow);
      this.quad([top[side], top[next], edge[next], edge[side]] as [Point, Point, Point, Point], tone, glow);
    }
    this.quad([top[3], top[2], top[1], top[0]] as [Point, Point, Point, Point], kind(4), glow);
    this.quad(foot as unknown as [Point, Point, Point, Point], kind(5), glow);
  }

  /** A square rail from one point to another, however it leans. */
  public beam(frame: Frame, from: Point, to: Point, half: number, of: Stuff): void {
    const along = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    const length = Math.hypot(...along) || 1;
    const [ax, ay, az] = along.map((value) => value / length) as [number, number, number];
    // Two directions across it, whichever way it points.
    const [ux, uy, uz] = Math.abs(ax) > 0.9 ? [0, 0, 1] : [1, 0, 0];
    const v = [ay * uz - az * uy, az * ux - ax * uz, ax * uy - ay * ux] as const;
    const wide = Math.hypot(...v) || 1;
    const [vx, vy, vz] = v.map((value) => value / wide) as [number, number, number];
    const w = [ay * vz - az * vy, az * vx - ax * vz, ax * vy - ay * vx] as const;
    const corners = ([from, to] as const).flatMap((end) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, c]) =>
      this.place(frame, end[0] + (w[0] * a + vx * c) * half, end[1] + (w[1] * a + vy * c) * half, end[2] + (w[2] * a + vz * c) * half)));
    const cut = this.endGrain(of, half > 0.02);
    for (let k = 0; k < 4; k += 1) this.quad([corners[k], corners[k + 4], corners[((k + 1) % 4) + 4], corners[(k + 1) % 4]] as [Point, Point, Point, Point], of);
    this.quad([corners[4], corners[7], corners[6], corners[5]] as [Point, Point, Point, Point], cut);
    this.quad([corners[0], corners[1], corners[2], corners[3]] as [Point, Point, Point, Point], cut);
  }

  /**
   * A round thing: a barrel, a jar, a candle. Rings that turn back inside make it hollow, and the last one is closed, so that a mug
   * has a lip and a bottom.
   */
  public turned(frame: Frame, x: number, z: number, rings: readonly (readonly [height: number, radius: number])[], of: Stuff, { sides = 10, glow = false, axis = 'y', y = 0 }: TurnedOptions = {}): void {
    const shade = 0.88 + this.random() * 0.2;
    const put = (a: number, height: number, b: number): Point =>
      axis === 'y' ? this.place(frame, x + a, y + height, z + b) : axis === 'x' ? this.place(frame, x + height, y - a, z + b) : this.place(frame, x + a, y - b, z + height);
    const at = (ring: number, side: number): Point => {
      const [height, radius] = rings[ring] as readonly [number, number];
      const angle = (side / sides) * Math.PI * 2;
      return put(Math.sin(angle) * radius, height, Math.cos(angle) * radius);
    };
    const origin = put(0, 0, 0);
    /** Which way a corner looks: round, and soft from ring to ring where the outline does not break. */
    const slope = (ring: number): readonly [number, number] => {
      const [[h0, r0], [h1, r1]] = [rings[ring]!, rings[ring + 1]!];
      const length = Math.hypot(h1 - h0, r1 - r0) || 1;
      return [(h1 - h0) / length, (r0 - r1) / length];
    };
    const slopes = rings.slice(1).map((_, ring) => slope(ring));
    const facing = (ring: number, side: number, end: 0 | 1): Point => {
      let [out, up] = slopes[ring]!;
      const next = slopes[ring + (end === 1 ? 1 : -1)];
      if (next && next[0] * out + next[1] * up > SOFT) [out, up] = [out + next[0], up + next[1]];
      const length = Math.hypot(out, up) || 1;
      const angle = (side / sides) * Math.PI * 2;
      const [px, py, pz] = put((Math.sin(angle) * out) / length, up / length, (Math.cos(angle) * out) / length);
      return [px - origin[0], py - origin[1], pz - origin[2]];
    };
    const toned = (by: number): Stuff => ({ tone: of.tone.map((channel) => channel * by) as unknown as Tone, surface: of.surface });
    for (let ring = 0; ring + 1 < rings.length; ring += 1) {
      for (let side = 0; side < sides; side += 1) {
        const stave = shade * (of.surface[2] === GRAIN ? 0.93 + ((side * 7) % 5) * 0.03 : 1);
        this.quad([at(ring, side), at(ring, side + 1), at(ring + 1, side + 1), at(ring + 1, side)], toned(stave), glow, sides >= ROUND ? [facing(ring, side, 0), facing(ring, side + 1, 0), facing(ring, side + 1, 1), facing(ring, side, 1)] : undefined);
      }
    }
    // Its ends are cut from one board, so that the grain runs across them.
    const end = (ring: number, turn: 1 | -1): void => {
      const [height, radius] = rings[ring] as readonly [number, number];
      const middle = put(0, height, 0);
      const shift = this.random() * 7;
      const flat = (side: number): Pair => [shift + Math.sin((side / sides) * Math.PI * 2) * radius, shift * 0.7 + Math.cos((side / sides) * Math.PI * 2) * radius];
      for (let side = 0; side < sides; side += 2) {
        const [a, b, c] = turn === 1 ? [side, side + 1, Math.min(sides, side + 2)] : [Math.min(sides, side + 2), side + 1, side];
        this.quad([middle, at(ring, a!), at(ring, b!), at(ring, c!)], toned(shade * 0.85), glow, undefined, [[shift, shift * 0.7], flat(a!), flat(b!), flat(c!)]);
      }
    };
    end(rings.length - 1, 1);
    if (axis !== 'y') end(0, -1);
  }

  /** A cloth or a net, seen from both sides: a grid of points, each where `at` puts it for 0..1 along and across. */
  public sheet(frame: Frame, along: number, across: number, at: (u: number, v: number) => Point, of: Stuff): void {
    const grid = Array.from({ length: along + 1 }, (_, i) => Array.from({ length: across + 1 }, (__, k) => this.place(frame, ...at(i / along, k / across))));
    const between = (a: Point, b: Point): Point => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const reach = (a: Point, b: Point): number => Math.hypot(...between(a, b));
    const shift = this.random() * 7;
    // One weave runs through the whole cloth.
    const [wide, long] = [reach(grid[0]![across]!, grid[along]![across]!) || 1, grid[0]!.slice(1).reduce((sum, here, k) => sum + reach(grid[0]![k]!, here), 0)];
    const threads = (i: number, k: number): Pair => [shift + (i / along) * wide, shift + (k / across) * long];
    const looks = (i: number, k: number, side: 1 | -1): Point => {
      const u = between(grid[Math.max(0, i - 1)]![k]!, grid[Math.min(along, i + 1)]![k]!);
      const v = between(grid[i]![Math.max(0, k - 1)]!, grid[i]![Math.min(across, k + 1)]!);
      const n: Point = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = (Math.hypot(...n) || 1) * side;
      return [n[0] / length, n[1] / length, n[2] / length];
    };
    for (let i = 0; i < along; i += 1) {
      for (let k = 0; k < across; k += 1) {
        const corners = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]] as const;
        const back = [corners[0], corners[3], corners[2], corners[1]] as const;
        this.quad(corners.map(([s, t]) => grid[s]![t]!) as never, of, false, corners.map(([s, t]) => looks(s, t, 1)), corners.map(([s, t]) => threads(s, t)));
        this.quad(back.map(([s, t]) => grid[s]![t]!) as never, of, false, back.map(([s, t]) => looks(s, t, -1)), back.map(([s, t]) => threads(s, t)));
      }
    }
  }

  public quad([a, b, c, d]: readonly [Point, Point, Point, Point], { tone, surface }: Stuff, glow = false, facing?: readonly Point[], map?: readonly Pair[]): void {
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]] as const;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
    const length = Math.hypot(...n);
    if (length < 1e-9) return;
    const first = this.positions.length / 3;
    const wide = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const tall = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    // The grain runs along the longer side.
    const uv = wide > tall ? [[0, 0], [0, wide], [tall, wide], [tall, 0]] : [[0, 0], [wide, 0], [wide, tall], [0, tall]];
    const shift = map ? 0 : this.random() * 7;
    [a, b, c, d].forEach((point, index) => {
      this.positions.push(...point);
      this.normals.push(...(facing?.[index] ?? [n[0] / length, n[1] / length, n[2] / length]));
      const [s, t] = (map ?? uv)[index] as [number, number];
      this.uvs.push(s + shift, t + shift * 0.7);
      this.colors.push(...tone);
      this.surfaces.push(...surface);
      this.glowing.push(glow);
    });
    this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  public part(): OpenPart {
    return {
      slot: 'room',
      preset: null,
      region: null,
      component: null,
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      colors: new Float32Array(this.colors),
      surface: new Uint8Array(this.surfaces),
      indices: this.positions.length / 3 > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices)
    };
  }

  private endGrain(of: Stuff, thick: boolean): Stuff {
    if (!thick || of.surface[2] !== GRAIN || of.surface.length !== SURFACE) return of;
    return { tone: of.tone.map((channel) => channel * 0.78) as unknown as Tone, surface: [END[0], 0, END[2], of.surface[3]] };
  }

  private place({ x, y, z, yaw }: Frame, px: number, py: number, pz: number): Point {
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    return [x + px * cos + pz * sin, y + py, z - px * sin + pz * cos];
  }
}
