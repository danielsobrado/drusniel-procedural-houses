import { expect, test } from 'vitest';
import { editableParts, editHouse, generateHouse, NO_EDITS, normalizeHouseEdits, type EditablePart, type HouseEditsInput, type HouseRecipe } from '../../src/library/index';
import { outer, volumesOf, type Volume } from '../../src/library/extend/hosts';
import { regrounded } from '../../src/library/extend/groundEdits';
import { createHouseRecipe } from '../../src/library/presets';

const volume = (recipe: HouseRecipe, id: string): Volume => volumesOf(recipe).find((entry) => entry.id === id)!;
const part = (recipe: HouseRecipe, id: string, edits: HouseEditsInput = NO_EDITS): EditablePart => editableParts(recipe, edits).parts.find((entry) => entry.id === id)!;
const pull = (recipe: HouseRecipe, id: string, measure: string, value: number) => part(recipe, id).grips.find((grip) => grip.measure === measure)!.pull(value);
const cottage = createHouseRecipe('cottage-turret');
const castle = createHouseRecipe('castle-fortification');

test('a tower is wider, higher and steeper by its grips, and everything else stays', () => {
  const wide = editHouse(cottage, pull(cottage, 'turret', 'width', 4.4).edits);
  expect(volume(wide, 'turret').footprint).toMatchObject({ width: 4.4, depth: 4.4 });
  expect(volume(wide, 'turret').position).toEqual(volume(cottage, 'turret').position);
  expect(volume(wide, 'cottage')).toEqual(volume(cottage, 'cottage'));
  const { height, roof } = volume(cottage, 'turret');
  expect(volume(editHouse(cottage, pull(cottage, 'turret', 'height', height + 1).edits), 'turret').height).toBeCloseTo(height + 1, 5);
  expect(volume(editHouse(cottage, pull(cottage, 'turret', 'ridge', roof.rise + 1).edits), 'turret').roof.rise).toBeCloseTo(roof.rise + 1, 5);
  expect(generateHouse(wide).bounds.min[0]).toBeLessThan(generateHouse(cottage).bounds.min[0]);
});

test('its rings go round it where its walls end', () => {
  const { rings, grips } = part(cottage, 'turret');
  const { position, height } = volume(cottage, 'turret');
  expect(rings!.map(({ kind }) => kind)).toEqual(['foot', 'eaves', 'roof']);
  for (const [x, y, z] of rings![1]!.points) {
    expect(y).toBeCloseTo(height, 5);
    expect(Math.hypot(x - position[0], z - position[1])).toBeGreaterThan(grips[0]!.at[0] - position[0] - 0.15);
  }
});

test('a tower keeps out of the way of a door, and slides past where it can', () => {
  const { move } = part(cottage, 'turret');
  const { position, footprint } = volume(cottage, 'cottage');
  const at = volume(cottage, 'turret').position;
  // Straight before the front of the cottage, where its door is.
  const { value, conflict } = move!.pull([position[0] - at[0], position[1] + footprint.depth / 2 + 1 - at[1]], false);
  expect(conflict).toBe('Attached turret would stand before a door.');
  const stands = editHouse(cottage, move!.pull(value, false).edits);
  expect(volume(stands, 'cottage').openings.filter(({ role }) => role === 'door')).toEqual(volume(cottage, 'cottage').openings.filter(({ role }) => role === 'door'));
});

test('near a corner of the house it is taken there, unless it is left unjoined', () => {
  const { move } = part(cottage, 'turret');
  const { position, rotation, footprint, thickness } = volume(cottage, 'cottage');
  expect(rotation).toBe(0);
  const size = outer({ footprint, thickness } as Volume);
  const at = volume(cottage, 'turret').position;
  // At the back, where no door is.
  const corner = [position[0] - size.width / 2 - at[0], position[1] - size.depth / 2 - at[1]] as const;
  const joined = move!.pull([corner[0] + 0.13, corner[1] - 0.12], true);
  expect(joined.joint?.label).toBe('on the corner of Rounded cottage');
  joined.value.forEach((value, axis) => expect(value).toBeCloseTo(corner[axis]!, 2));
  expect(move!.pull([corner[0] + 0.13, corner[1] - 0.12], false).joint).toBeNull();
});

test('walls that end in a tower go with it, and the others stay', () => {
  const ends = (recipe: HouseRecipe) => volumesOf(recipe).filter((entry) => 'length' in entry && !(entry as { path?: unknown }).path).map((entry) => {
    const { id, position: [x, z], rotation, length } = entry as Volume & { length: number };
    const [cos, sin] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)];
    return { id, ends: [-1, 1].map((way) => [x + (cos * length * way) / 2, z + (sin * length * way) / 2] as const) };
  });
  const from = volume(castle, 'tower-ne').position;
  const { edits, value } = part(castle, 'tower-ne').move!.pull([1.5, -1], false);
  expect(value).toEqual([1.5, -1]);
  const [before, after] = [ends(castle), ends(editHouse(castle, edits))];
  let followed = 0;
  before.forEach((wall, index) => wall.ends.forEach(([x, z], end) => {
    const inside = Math.hypot(x - from[0], z - from[1]) < 2.3;
    const [nx, nz] = after[index]!.ends[end]!;
    followed += Number(inside);
    expect(nx, wall.id).toBeCloseTo(x + (inside ? 1.5 : 0), 2);
    expect(nz, wall.id).toBeCloseTo(z + (inside ? -1 : 0), 2);
  }));
  expect(followed).toBeGreaterThan(0);
});

test('what stands on a tower rises with it, and a column goes with its basin', () => {
  const keep = volume(castle, 'keep');
  const lookout: Volume = { ...keep, id: 'lookout', elevation: keep.height, height: 2.5, footprint: { ...keep.footprint, width: 3, depth: 3 }, position: [keep.position[0] + 1, keep.position[1]] };
  const changed = regrounded([...volumesOf(castle), lookout], keep, { tall: 1, x: 2 }).find(({ id }) => id === 'lookout')!;
  expect(changed).toMatchObject({ elevation: keep.height + 1, position: [keep.position[0] + 3, keep.position[1]] });
  const fountain = createHouseRecipe('lumeshire-plaza-fountain');
  const [basin, column] = editableParts(fountain, NO_EDITS).parts;
  const { edits } = basin!.move!.pull([1, 0], false);
  for (const { id } of [basin!, column!]) expect(volume(editHouse(fountain, edits), id).position[0]).toBeCloseTo(volume(fountain, id).position[0] + 1, 5);
});

test('edits of towers are written to a file and read back the same', () => {
  const { edits } = part(cottage, 'turret').move!.pull([-0.6, -0.5], false);
  expect(Object.keys(edits.stretches.turret!).sort()).toEqual(['x', 'z']);
  expect(normalizeHouseEdits(JSON.parse(JSON.stringify(edits)))).toEqual(edits);
  // Pulled back to where it was, nothing is left of it.
  expect(part(cottage, 'turret', edits).move!.pull([0, 0], false).edits.stretches).toEqual({});
});

test('shapes can be rotated in place, snap to 15 degrees with joins, and round-trip cleanly', () => {
  const turret = part(cottage, 'turret');
  expect(turret.turn).toBeTruthy();
  const baseRotation = volume(cottage, 'turret').rotation;
  const { edits, value } = turret.turn!.pull(43, true);
  expect(value).toBe(45);
  expect(edits.stretches.turret).toEqual({ turn: 45 });
  expect(normalizeHouseEdits(JSON.parse(JSON.stringify(edits)))).toEqual(edits);
  expect(volume(editHouse(cottage, edits), 'turret').rotation).toBeCloseTo(baseRotation + 45, 3);
  // Turning back to 0 clears the stretch cleanly.
  expect(part(cottage, 'turret', edits).turn!.pull(0, true).edits.stretches).toEqual({});
});
