import { describe, expect, test } from 'vitest';
import { createFootprint, generateHouse, type HouseMesh } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { createHouseWalkMap } from '../../src/library/collision';
import { roomsReached } from './walkable';

const open = (id: string): HouseMesh => generateHouse(createHouseRecipe(id), { interior: true });
const tavern = open('house-tavern');

describe('a house with an inside', () => {
  test.each(['house-deck-tavern', 'wyrmreach-inn-roadside', 'grukmar-goblin-inn-roadside', 'grukmar-orc-house-courtyard'])('%s lets a body into every room', (id) => {
    const reached = roomsReached(open(id));
    expect(reached.length).toBeGreaterThan(0);
    expect(reached).not.toContain(false);
  });

  test('has windows and a door that light its rooms', () => {
    const [room] = tavern.interior!.rooms;
    expect(room!.openings.some(({ kind }) => kind === 'window')).toBe(true);
    expect(room!.openings.some(({ kind }) => kind !== 'window')).toBe(true);
    const lights = tavern.parts.flatMap(({ room: light }) => (light ? [...light] : []));
    // Open air outside, shade within.
    expect(lights).toContain(255);
    expect(lights.some((value) => value < 60)).toBe(true);
  });

  test('is furnished with boxes whose faces look outward', () => {
    for (const { slot, positions: p, normals: n, indices } of tavern.parts) {
      if (slot !== 'room') continue;
      let turned = 0;
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
        const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!);
        const v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
        const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        if (cross[0]! * n[a]! + cross[1]! * n[a + 1]! + cross[2]! * n[a + 2]! < -1e-9) turned += 1;
      }
      expect(turned).toBe(0);
    }
  });

  test('stays as it was when nobody asks for its inside', () => {
    const shut = generateHouse(createHouseRecipe('house-tavern'));
    expect(shut.interior ?? null).toBeNull();
    expect(shut.parts.some(({ slot, room }) => slot === 'room' || room)).toBe(false);
  });

  test('has walls that keep a body out, and a floor that carries it', () => {
    const walk = createHouseWalkMap(tavern);
    const { min, max } = tavern.bounds;
    const [x, z] = walk.keepOut(min[0] + 1.2, max[2] - 0.6, 0, 0.27);
    expect(Number.isFinite(x + z)).toBe(true);
    expect(walk.keepOut(60, 60, 0, 0.27)).toEqual([60, 60]);
  });
});

describe('a footprint', () => {
  const foot = createFootprint(tavern);

  test('covers the rooms and nothing far away', () => {
    const [x, z] = tavern.interior!.rooms[0]!.middle;
    expect(foot.at(x, z)).toBe(0);
    expect(foot.at(tavern.bounds.max[0] + 1.5, tavern.bounds.max[2] + 1.5)).toBeGreaterThan(1);
    expect(foot.at(500, 0)).toBe(Infinity);
  });

  test('leaves out eaves that only hang over the ground', () => {
    const covered = foot.distances.filter((away) => away === 0).length * foot.step ** 2;
    const { min, max } = tavern.bounds;
    expect(covered).toBeLessThan((max[0] - min[0]) * (max[2] - min[2]));
    expect(covered).toBeGreaterThan(10);
  });
});
