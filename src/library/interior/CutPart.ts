import type { OpenPart } from '../meshPieces';

export type Place = readonly [number, number, number];
type Triangle = readonly [number, number, number];
type Channel = 'positions' | 'normals' | 'uvs' | 'colors' | 'surface';

const SIZES: Readonly<Record<Channel, number>> = { positions: 3, normals: 3, uvs: 2, colors: 3, surface: 4 };

const OPEN_AIR = 255 << 8;

/** A part whose triangles are being cut in smaller ones. */
export class CutPart {
  public count: number;

  private readonly added: Record<Channel, number[]> = { positions: [], normals: [], uvs: [], colors: [], surface: [] };
  private readonly channels: readonly Channel[];
  private readonly first: number;
  private readonly middles = new Map<number, number>();

  public constructor(private readonly part: OpenPart) {
    this.first = this.count = part.positions.length / 3;
    this.channels = (Object.keys(SIZES) as Channel[]).filter((channel) => part[channel]);
  }

  public at(vertex: number): Place {
    return [this.value('positions', vertex, 0), this.value('positions', vertex, 1), this.value('positions', vertex, 2)];
  }

  public facing(vertex: number): Place {
    return [this.value('normals', vertex, 0), this.value('normals', vertex, 1), this.value('normals', vertex, 2)];
  }

  public span(triangle: Triangle): readonly [Place, Place] {
    const places = triangle.map((vertex) => this.at(vertex)) as [Place, Place, Place];
    const over = (of: (...values: number[]) => number): Place => [0, 1, 2].map((k) => of(...places.map((place) => place[k] as number))) as unknown as Place;
    return [over(Math.min), over(Math.max)];
  }

  /** Two halves of a triangle, cut across its longest edge; null when no edge is longer than `largest`. */
  public cut(triangle: Triangle, largest: number): readonly [Triangle, Triangle] | null {
    let [longest, edge] = [largest, -1];
    for (let k = 0; k < 3; k += 1) {
      const [a, b] = [this.at(triangle[k] as number), this.at(triangle[(k + 1) % 3] as number)];
      const long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (long > longest) [longest, edge] = [long, k];
    }
    if (edge < 0) return null;
    const [a, b, c] = [triangle[edge], triangle[(edge + 1) % 3], triangle[(edge + 2) % 3]] as [number, number, number];
    const middle = this.middle(a, b);
    return [[a, middle, c], [middle, b, c]];
  }

  /** A new vertex a share of the way from one to another. */
  public between(a: number, b: number, share: number): number {
    for (const channel of this.channels) for (let k = 0; k < SIZES[channel]; k += 1) this.added[channel].push(this.value(channel, a, k) * (1 - share) + this.value(channel, b, k) * share);
    return this.count++;
  }

  public copy(vertex: number): number {
    for (const channel of this.channels) for (let k = 0; k < SIZES[channel]; k += 1) this.added[channel].push(this.value(channel, vertex, k));
    return this.count++;
  }

  /** The part with these triangles, and with only the vertices they use. `light` holds two bytes for each vertex in a room. */
  public finish(indices: readonly number[], light: ReadonlyMap<number, number>, owners?: ReadonlyMap<number, number>): { part: OpenPart; light: Uint8Array } {
    const places = new Int32Array(this.count).fill(-1);
    const used: number[] = [];
    const next = indices.map((vertex) => {
      if (places[vertex] === -1) places[vertex] = used.push(vertex) - 1;
      return places[vertex] as number;
    });
    const channel = (name: Channel): Float32Array => {
      const size = SIZES[name];
      const values = new Float32Array(used.length * size);
      used.forEach((vertex, index) => { for (let k = 0; k < size; k += 1) values[index * size + k] = this.value(name, vertex, k); });
      return values;
    };
    const { part } = this;
    const lit = new Uint8Array(used.length * 2);
    used.forEach((vertex, index) => {
      const packed = light.get(vertex) ?? OPEN_AIR;
      lit[index * 2] = packed >> 8;
      lit[index * 2 + 1] = packed & 255;
    });
    return {
      part: {
        ...(owners ? {samples: Uint16Array.from(used, vertex => owners.get(vertex) ?? 0)} : {}),
        ...part,
        positions: channel('positions'), normals: channel('normals'),
        uvs: part.uvs && channel('uvs'), colors: part.colors && channel('colors'),
        surface: part.surface ? Uint8Array.from(channel('surface')) : null,
        indices: used.length > 65535 ? new Uint32Array(next) : new Uint16Array(next)
      },
      light: lit
    };
  }

  private value(channel: Channel, vertex: number, k: number): number {
    const size = SIZES[channel];
    return (vertex < this.first ? this.part[channel]?.[vertex * size + k] : this.added[channel][(vertex - this.first) * size + k]) ?? 0;
  }

  private middle(a: number, b: number): number {
    const key = Math.min(a, b) * 2 ** 26 + Math.max(a, b);
    const known = this.middles.get(key);
    if (known !== undefined) return known;
    this.middles.set(key, this.count);
    return this.between(a, b, 0.5);
  }
}
