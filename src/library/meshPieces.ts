import type { HouseBounds, HousePart } from './HouseMesh';

/** A part before its shade is baked. */
export type OpenPart = Omit<HousePart, 'occlusion' | 'room'>;

/** Corners this close, in metres, are one place. */
const GRID = 0.002;
const REACH = 65536;

/** Loose pieces of a part: each its triangles, as offsets into `indices`. */
export function loosePieces({ positions, indices }: OpenPart): number[][] {
  const parent = new Uint32Array(positions.length / 3);
  const places = new Map<number, number>();
  for (let vertex = 0; vertex < parent.length; vertex += 1) {
    const at = (k: number): number => Math.round((positions[vertex * 3 + k] as number) / GRID) + REACH / 2;
    const key = (at(0) * REACH + at(1)) * REACH + at(2);
    const first = places.get(key);
    parent[vertex] = first ?? vertex;
    if (first === undefined) places.set(key, vertex);
  }
  const root = (vertex: number): number => {
    let at = vertex;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at] as number] as number;
      at = parent[at] as number;
    }
    return at;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i] as number);
    parent[root(indices[i + 1] as number)] = a;
    parent[root(indices[i + 2] as number)] = a;
  }
  const pieces = new Map<number, number[]>();
  for (let i = 0; i < indices.length; i += 3) {
    const id = root(indices[i] as number);
    const piece = pieces.get(id);
    if (piece) piece.push(i);
    else pieces.set(id, [i]);
  }
  return [...pieces.values()];
}

export function boundsOf(parts: readonly OpenPart[]): HouseBounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of parts) {
    for (let i = 0; i < positions.length; i += 3) {
      for (let k = 0; k < 3; k += 1) {
        const value = positions[i + k] as number;
        if (value < (min[k] as number)) min[k] = value;
        if (value > (max[k] as number)) max[k] = value;
      }
    }
  }
  return { min, max };
}

/** Writes a part anew, vertex by vertex. */
export class PartWriter {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  private readonly copied: Uint32Array;

  public constructor(private readonly source: OpenPart) {
    this.copied = new Uint32Array(source.positions.length / 3);
  }

  /** Keeps a triangle as it is. */
  public keep(offset: number): void {
    for (let k = 0; k < 3; k += 1) {
      const vertex = this.source.indices[offset + k] as number;
      let next = (this.copied[vertex] as number) - 1;
      if (next < 0) {
        const { positions, normals } = this.source;
        const at = vertex * 3;
        next = this.add(
          [positions[at] as number, positions[at + 1] as number, positions[at + 2] as number],
          [normals[at] as number, normals[at + 1] as number, normals[at + 2] as number],
          vertex
        );
        this.copied[vertex] = next + 1;
      }
      this.indices.push(next);
    }
  }

  /** Adds a corner that takes its colour and coordinates from a vertex of the source. */
  public add(position: readonly number[], normal: readonly number[], like: number): number {
    const { uvs, colors } = this.source;
    this.positions.push(position[0] as number, position[1] as number, position[2] as number);
    this.normals.push(normal[0] as number, normal[1] as number, normal[2] as number);
    if (uvs) this.uvs.push(uvs[like * 2] as number, uvs[like * 2 + 1] as number);
    if (colors) this.colors.push(colors[like * 3] as number, colors[like * 3 + 1] as number, colors[like * 3 + 2] as number);
    return this.positions.length / 3 - 1;
  }

  public quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  public finish(): OpenPart {
    return {
      ...this.source,
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: this.source.uvs && new Float32Array(this.uvs),
      colors: this.source.colors && new Float32Array(this.colors),
      indices: this.positions.length / 3 <= 65535 ? new Uint16Array(this.indices) : new Uint32Array(this.indices)
    };
  }
}
