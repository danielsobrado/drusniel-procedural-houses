import { describe, expect, it } from 'vitest';
import { createHouseRecipe } from '../../src/library/presets';
import { generateHouse } from '../../src/library/generateHouse';

const open = (design: string, seed = 7) => generateHouse({ ...createHouseRecipe(design), seed }, { interior: true } as never);
const SEEDS = [7, 23, 71];

describe('what a room is for', () => {
  it.each([
    ['zuraldi-inn-tavern', 'tavern', ['hearth', 'long-table', 'casks', 'counter']],
    ['frostgard-inn-tavern', 'tavern', ['hearth', 'long-table', 'pegs', 'firewood']],
    ['grukmar-goblin-inn-tavern', 'tavern', ['hearth', 'long-table', 'net']],
    ['house-smithy', 'smithy', ['forge', 'anvil']],
    ['house-bakery', 'bakery', ['oven', 'dough-table']],
    ['house-cottage', 'home', ['hearth', 'table', 'bed']]
  ])('%s is a %s with what belongs there, whatever its seed', (design, use, wanted) => {
    for (const seed of SEEDS) {
      const { interior } = open(design, seed);
      const main = [...(interior?.rooms ?? [])].sort((a, b) => b.area - a.area)[0];
      expect(main?.use).toBe(use);
      const ids = main?.pieces.map(({ id }) => id) ?? [];
      expect(ids, `${design} ${seed}`).toEqual(expect.arrayContaining(wanted));
    }
  });
});

describe('the surface of furniture', () => {
  it('gives every vertex of a room four bytes and every other part none', () => {
    const house = open('zuraldi-inn-tavern');
    const room = house.parts.find(({ slot }) => slot === 'room');
    expect(room?.surface?.length).toBe((room?.positions.length ?? 0) / 3 * 4);
    for (const part of house.parts) if (part.slot !== 'room') expect(part.surface ?? null).toBeNull();
    // Wood, cloth, stone, glaze and end grain are all there, and some iron.
    const seen = new Set<number>();
    let metal = 0;
    room?.surface?.forEach((value, index) => {
      if (index % 4 === 2) seen.add(value);
      if (index % 4 === 1) metal = Math.max(metal, value);
    });
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 51, 102, 153, 204]);
    expect(metal).toBeGreaterThan(120);
  });

  it('has normals of length one', () => {
    const room = open('zuraldi-inn-tavern').parts.find(({ slot }) => slot === 'room');
    const { normals } = room as { normals: Float32Array };
    for (let i = 0; i < normals.length; i += 3) expect(Math.abs(Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!) - 1)).toBeLessThan(0.02);
  });
});

it('puts the same things in the same places every time', () => {
  const [first, second] = [open('frostgard-inn-tavern'), open('frostgard-inn-tavern')];
  expect(second.interior?.rooms).toEqual(first.interior?.rooms);
});
