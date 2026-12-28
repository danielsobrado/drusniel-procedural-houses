import type { HouseMesh } from './HouseMesh';
import { findStones } from './walls/stones';

/** The same mesh with its stones, beams and tiles told apart. */
export function withPieces(mesh: HouseMesh): HouseMesh {
  return { ...mesh, parts: mesh.parts.map((part) => (part.stones ? part : { ...part, stones: findStones(part.positions, part.indices) })) };
}
