import type { HouseEdits, HouseMesh, HouseRecipe } from '../../src/library/index';
import { stretched } from '../../src/library/extend/editHouse';
import { outOfHost } from '../../src/library/extend/hosts';
import { groundOf, topOf } from '../../src/library/extend/rules';

/** The highest surface over a spot, as a rain drop finds it. */
function topOver({ parts }: HouseMesh, spots: readonly (readonly [number, number])[]): number[] {
  const tops = spots.map(() => -Infinity);
  const [xs, zs] = [spots.map(([x]) => x), spots.map(([, z]) => z)];
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  for (const { positions, indices } of parts) {
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
      const [ax, az, bx, bz, cx, cz] = [positions[a]!, positions[a + 2]!, positions[b]!, positions[b + 2]!, positions[c]!, positions[c + 2]!];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-9) continue;
      const [x0, x1, z0, z1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(az, bz, cz), Math.max(az, bz, cz)];
      if (x1 < west || x0 > east || z1 < south || z0 > north) continue;
      for (let index = 0; index < spots.length; index += 1) {
        const [x, z] = [xs[index]!, zs[index]!];
        if (x < x0 || x > x1 || z < z0 || z > z1) continue;
        const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
        const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        tops[index] = Math.max(tops[index]!, positions[a + 1]! + u * (positions[b + 1]! - positions[a + 1]!) + v * (positions[c + 1]! - positions[a + 1]!));
      }
    }
  }
  return tops;
}

/** Spots on the extensions of a house, and just behind them in the house, where it would rain in. `designed` is the recipe before its edits. */
export function rainsIn(designed: HouseRecipe, edits: HouseEdits, mesh: HouseMesh): string[] {
  const { hosts } = stretched(designed, edits);
  return edits.extensions.flatMap((extension) => {
    const host = hosts.find(({ id }) => id === extension.host)!;
    const { x0, x1, z0, z1 } = groundOf(host, extension);
    const across = extension.side === 'front' || extension.side === 'back';
    // Half a metre of the house belongs to the joint.
    const [w, e, s, n] = [x0 - (extension.side === 'right' ? 0.5 : 0), x1 + (extension.side === 'left' ? 0.5 : 0), z0 - (extension.side === 'front' ? 0.5 : 0), z1 + (extension.side === 'back' ? 0.5 : 0)];
    const spots: [number, number][] = [];
    for (let x = w + 0.15; x < e - 0.1; x += 0.13) for (let z = s + 0.15; z < n - 0.1; z += 0.13) spots.push(outOfHost(host, x, z));
    const top = topOf(host, extension);
    const wet = topOver(mesh, spots).filter((y) => y < top - 0.12).length;
    return wet > 0 ? [`${extension.id} ${across ? 'across' : 'along'} ${extension.side}: ${wet} of ${spots.length} spots`] : [];
  });
}
