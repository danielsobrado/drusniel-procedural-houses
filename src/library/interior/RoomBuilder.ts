import type { OpenPart } from '../meshPieces';

export type Tone = readonly [number, number, number];
export type Point = readonly [number, number, number];

/** Where a piece of furniture stands: its middle on the floor, and which way it faces. */
export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

/** Corners of each side of a box, counted so that it faces out. */
const FACES = [[4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3], [7, 6, 5, 4], [0, 1, 2, 3]] as const;

/** Collects everything inside a house in one buffer. What burns is told apart, because it gives light. */
export class RoomBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  private readonly glowing: boolean[] = [];

  public constructor(private readonly random: () => number) {}

  public get empty(): boolean {
    return this.indices.length === 0;
  }

  /** Which vertices are flame. */
  public get flames(): readonly boolean[] {
    return this.glowing;
  }

  /** A box in a frame: from `low` to `high`, a little askew and unlike its neighbour in tone, as handmade things are. */
  public box(frame: Frame, low: Point, high: Point, tone: Tone, { skew = 0.006, taper = 0, tint = 0.16, glow = false, only }: { skew?: number; taper?: number; tint?: number; glow?: boolean; only?: 'top' | 'bottom' } = {}): void {
    const shade = 1 - tint / 2 + this.random() * tint;
    const off = (): number => (this.random() - 0.5) * 2 * skew;
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].flatMap(([a, b]) => [0, 1].map((c) => {
      const inset = c === 1 ? taper : 0;
      const x = (a ? high[0] - inset : low[0] + inset) + off();
      const z = (b ? high[2] - inset : low[2] + inset) + off();
      return this.place(frame, x, (c ? high[1] : low[1]) + off() * 0.5, z);
    }));
    const order = [0, 2, 4, 6, 1, 3, 5, 7].map((index) => corners[index] as Point);
    // Of a board in a floor nobody sees more than one side.
    for (const face of only ? [FACES[only === 'top' ? 4 : 5]] : FACES) this.quad(face.map((index) => order[index] as Point) as [Point, Point, Point, Point], tone.map((channel) => channel * shade) as unknown as Tone, glow);
  }

  /** A square rail from one point to another, however it leans. */
  public beam(frame: Frame, from: Point, to: Point, half: number, tone: Tone): void {
    const along = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    const flat = Math.hypot(along[1], along[2]) || 1;
    const across = [0, -along[2] / flat, along[1] / flat] as const;
    const corners = ([from, to] as const).flatMap((end) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, c]) =>
      this.place(frame, end[0] + a * half, end[1] + across[1] * c * half, end[2] + across[2] * c * half)));
    // The sides face out whichever way it leans.
    for (let k = 0; k < 4; k += 1) this.quad([corners[k], corners[k + 4], corners[((k + 1) % 4) + 4], corners[(k + 1) % 4]] as [Point, Point, Point, Point], tone);
    this.quad([corners[4], corners[7], corners[6], corners[5]] as [Point, Point, Point, Point], tone);
  }

  /** An upright round thing with a belly: a barrel, a jar, a candle. */
  public turned(frame: Frame, x: number, z: number, rings: readonly (readonly [height: number, radius: number])[], tone: Tone, { sides = 10, glow = false } = {}): void {
    const shade = 0.88 + this.random() * 0.2;
    const at = (ring: number, side: number): Point => {
      const [height, radius] = rings[ring] as readonly [number, number];
      const angle = (side / sides) * Math.PI * 2;
      return this.place(frame, x + Math.sin(angle) * radius, height, z + Math.cos(angle) * radius);
    };
    for (let ring = 0; ring + 1 < rings.length; ring += 1) {
      for (let side = 0; side < sides; side += 1) {
        const stave = shade * (0.93 + ((side * 7) % 5) * 0.03);
        this.quad([at(ring, side), at(ring, side + 1), at(ring + 1, side + 1), at(ring + 1, side)], tone.map((channel) => channel * stave) as unknown as Tone, glow);
      }
    }
    const top = rings.length - 1;
    const [height] = rings[top] as readonly [number, number];
    for (let side = 0; side < sides; side += 2) {
      this.quad([this.place(frame, x, height, z), at(top, side), at(top, side + 1), at(top, side + 2)], tone.map((channel) => channel * shade * 0.8) as unknown as Tone, glow);
    }
  }

  public quad([a, b, c, d]: readonly [Point, Point, Point, Point], tone: Tone, glow = false): void {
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
    const shift = this.random() * 7;
    [a, b, c, d].forEach((point, index) => {
      this.positions.push(...point);
      this.normals.push(n[0] / length, n[1] / length, n[2] / length);
      const [s, t] = uv[index] as [number, number];
      this.uvs.push(s + shift, t + shift * 0.7);
      this.colors.push(...tone);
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
      indices: this.positions.length / 3 > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices)
    };
  }

  private place({ x, y, z, yaw }: Frame, px: number, py: number, pz: number): Point {
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    return [x + px * cos + pz * sin, y + py, z - px * sin + pz * cos];
  }
}
