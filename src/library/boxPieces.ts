import type { OpenPart, PartWriter } from './meshPieces';

type Vector = readonly [number, number, number];

const BOX_TRIANGLES = 12;
/** Curved and branching pieces have more triangles than any board or stone. */
const MOST_TRIANGLES = 130;
/** A box may cover this much more surface than the piece it stands for. */
const LARGEST_GROWTH = 1.22;
const SQUARE = 0.12;

const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function unit(a: Vector): Vector {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

interface Face {
  readonly normal: Vector;
  readonly area: number;
}

function faceOf(part: OpenPart, offset: number): Face {
  const point = (k: number): Vector => {
    const at = (part.indices[offset + k] as number) * 3;
    return [part.positions[at] as number, part.positions[at + 1] as number, part.positions[at + 2] as number];
  };
  const [a, b, c] = [point(0), point(1), point(2)];
  const normal = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
  return { normal: unit(normal), area: Math.hypot(...normal) / 2 };
}

/** The three square directions of a block, from its largest faces, or undefined when it has none. */
function axesOf(faces: readonly Face[]): readonly [Vector, Vector, Vector] | undefined {
  let largest: Face | undefined;
  for (const face of faces) if (!largest || face.area > largest.area) largest = face;
  if (!largest || !largest.area) return undefined;
  const first = largest.normal;
  let perpendicular: Face | undefined;
  for (const face of faces) {
    if (face.area > (perpendicular?.area ?? 0) && Math.abs(dot(face.normal, first)) < SQUARE) perpendicular = face;
  }
  if (!perpendicular) return undefined;
  const second = perpendicular.normal;
  const third = unit(cross(first, second));
  return [first, unit(cross(third, first)), third];
}

/**
 * Writes a bevelled board or stone as a plain box, with the colours and coordinates of the corners
 * it had. False when the piece is no block; then nothing is written.
 */
export function writeAsBox(part: OpenPart, piece: readonly number[], writer: PartWriter): boolean {
  if (piece.length <= BOX_TRIANGLES || piece.length > MOST_TRIANGLES) return false;
  const faces = piece.map((offset) => faceOf(part, offset));
  const axes = axesOf(faces);
  if (!axes) return false;
  const unique = new Set<number>();
  for (const offset of piece) for (let i = 0; i < 3; i++) unique.add(part.indices[offset + i] as number);
  const vertices = [...unique];
  const place = (vertex: number, from: Float32Array): Vector =>
    [from[vertex * 3] as number, from[vertex * 3 + 1] as number, from[vertex * 3 + 2] as number];
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const vertex of vertices) {
    const position = place(vertex, part.positions);
    axes.forEach((axis, k) => {
      const along = dot(position, axis);
      low[k] = Math.min(low[k] as number, along);
      high[k] = Math.max(high[k] as number, along);
    });
  }
  const [w, h, d] = [0, 1, 2].map((k) => (high[k] as number) - (low[k] as number)) as unknown as Vector;
  const area = faces.reduce((sum, face) => sum + face.area, 0);
  if (2 * (w * h + h * d + d * w) > area * LARGEST_GROWTH) return false;

  for (let k = 0; k < 3; k += 1) {
    const [u, v] = [(k + 1) % 3, (k + 2) % 3];
    for (const side of [-1, 1]) {
      const normal = (axes[k] as Vector).map((value) => value * side) as unknown as Vector;
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => {
        const along = [0, 0, 0];
        along[k] = (side < 0 ? low[k] : high[k]) as number;
        along[u] = (s ? high[u] : low[u]) as number;
        along[v] = (t ? high[v] : low[v]) as number;
        const position = [0, 1, 2].map((axis) =>
          axes.reduce((sum, direction, index) => sum + (direction[axis] as number) * (along[index] as number), 0)) as unknown as Vector;
        let like = vertices[0] as number;
        let best = Infinity;
        for (const vertex of vertices) {
          const at = vertex * 3;
          const { normals, positions } = part;
          const penalty = (1 - ((normals[at] as number) * normal[0] + (normals[at + 1] as number) * normal[1]
            + (normals[at + 2] as number) * normal[2])) * 100;
          if (penalty >= best) continue;
          const off = penalty + Math.hypot((positions[at] as number) - position[0],
            (positions[at + 1] as number) - position[1], (positions[at + 2] as number) - position[2]);
          if (off < best) {
            best = off;
            like = vertex;
          }
        }
        return writer.add(position, normal, like);
      }) as [number, number, number, number];
      if (side > 0) writer.quad(...corners);
      else writer.quad(corners[3], corners[2], corners[1], corners[0]);
    }
  }
  return true;
}
