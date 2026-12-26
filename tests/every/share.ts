import { expect, test } from 'vitest';
import { createFootprint } from '../../src/library/index';
import { visitShare } from '../library/walkable';

const SHARES = 8;

/** One eighth of all designs, so that every core can take a file. */
export function walkShare(share: number): void {
  test(`every room can be walked to, share ${share + 1} of ${SHARES}`, () => {
    const shut: string[] = [];
    let designs = 0;
    for (const { id, mesh, rooms, reached } of visitShare(share, SHARES)) {
      designs += 1;
      if (reached < rooms) shut.push(`${id}: ${reached} of ${rooms} rooms`);
      // A lantern on a wall has no foot.
      if (mesh.bounds.min[1] < 0.2 && !createFootprint(mesh).distances.some((away) => away === 0)) shut.push(`${id}: does not touch the ground`);
    }
    expect(designs).toBeGreaterThan(40);
    expect(shut).toEqual([]);
  }, 900_000);
}
