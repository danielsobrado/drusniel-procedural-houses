import assert from 'node:assert/strict';
import { test } from 'vitest';
import { planWorkshopComposition } from '../../src/kernel/workshop/ProceduralWorkshopComposition.js';
import { createShapePreset } from '../../src/kernel/workshop/shapes/ShapePresets.js';
import { ShapeMesh } from '../../src/kernel/workshop/shapes/ShapeMesh.js';
import { STAKE } from '../../src/kernel/workshop/shapes/ShapeBoarding.js';
import { buildShapeRoof } from '../../src/kernel/workshop/shapes/ShapeRoofBuilder.js';
import { createShapeRoofSurface } from '../../src/kernel/workshop/shapes/ShapeRoofSurface.js';
import { buildShapeWalls } from '../../src/kernel/workshop/shapes/ShapeWallBuilder.js';

const SLOTS = ['walls', 'roof', 'shakes', 'trim', 'inserts', 'boards', 'glazing', 'deck', 'foliage', 'metal', 'flashing'];
const hut = (change = {}) => ({
  id: 'hut', label: 'Hut', kind: 'curved-volume', surface: 'planks', boarding: 'logs', thickness: 0.34, height: 3,
  footprint: { family: 'rounded', width: 8, depth: 6, cornerRadius: 0 },
  roof: { family: 'gable', rise: 3, overhang: 0.6, sweep: 0, sag: 0, cover: 'boards', heads: 'crossed' },
  openings: [{ id: 'door', role: 'door', profile: 'square', at: 18 / 28, bottom: 0, width: 1.2, height: 2.1 }], ...change,
});
const planOf = (primitive) => planWorkshopComposition({ composition: { version: 1, primitives: [primitive] } }).shapePlans[0];
const build = (plan, builder, detail = 3) => {
  const meshes = Object.fromEntries(SLOTS.map((slot) => [slot, new ShapeMesh()]));
  builder(plan, meshes, { seed: 7, detail });
  return meshes;
};
const vertices = ({ positions }) => Array.from({ length: positions.length / 3 }, (_, i) => positions.slice(i * 3, i * 3 + 3));

test('logs climb the gable under the roof, run on past the corners and leave the door free', () => {
  const plan = planOf(hut()), roof = createShapeRoofSurface(plan), logs = vertices(build(plan, buildShapeWalls).boards);
  assert.ok(Math.max(...logs.map((v) => v[1])) > 4.5);
  for (const [x, y, z] of logs) if (Math.abs(x) < 4 && Math.abs(z) < 3) assert.ok(y <= roof.heightAt(x, z) + 0.02, `A log at ${y} pierces the roof.`);
  assert.ok(Math.max(...logs.map((v) => v[0])) > 4.4 && Math.max(...logs.map((v) => v[2])) > 3.4);
  assert.ok(!logs.some(([x, y, z]) => Math.abs(x) < 0.5 && y < 2 && z > 2.5), 'A log crosses the door.');
});

test('a boarded roof keeps to its own mesh, and carved heads cross above the ridge', () => {
  const plan = planOf(hut()), roof = build(plan, buildShapeRoof);
  assert.ok(roof.shakes.positions.length > 0);
  assert.equal(roof.roof.positions.length > roof.shakes.positions.length, false);
  const ridge = Math.max(...vertices(roof.shakes).map((v) => v[1]));
  assert.ok(Math.max(...vertices(roof.inserts).map((v) => v[1])) > ridge + 0.4);
});

test('poles lie along both slopes, on the boards and not in them, and face outwards', () => {
  const change = (poles) => planOf(hut({ roof: { family: 'gable', rise: 3, overhang: 0.6, sweep: 0, sag: 0, cover: 'boards', poles } }));
  const plan = change('laid'), surface = createShapeRoofSurface(plan);
  const bare = build(change('none'), buildShapeRoof).shakes, laid = build(plan, buildShapeRoof).shakes;
  const known = new Set(vertices(bare).map(String)), added = vertices(laid).filter((v) => !known.has(String(v)));
  assert.ok(added.length > 200);
  for (const side of [-1, 1]) assert.ok(added.some((v) => v[2] * side > 1));
  for (const [x, y, z] of added) assert.ok(y > surface.heightAt(x, z) - 0.01, `A pole at ${y} sinks into the roof.`);
  const top = added.reduce((best, v) => (v[1] > best[1] ? v : best)), index = vertices(laid).findIndex((v) => String(v) === String(top));
  assert.ok(laid.normals[index * 3 + 1] > 0);
});

test('boards on end climb the gable of a boarded house too', () => {
  const plan = planOf(hut({ boarding: undefined })), roof = createShapeRoofSurface(plan), boards = vertices(build(plan, buildShapeWalls).boards);
  assert.ok(Math.max(...boards.map((v) => v[1])) > 5);
  for (const [x, y, z] of boards) assert.ok(y <= roof.heightAt(x, z) + 0.02, `A board at ${y} pierces the roof.`);
});

test('stakes end each at its own height, a little over their fence', () => {
  const plan = planOf({ id: 'fence', label: 'Fence', kind: 'curved-wall', surface: 'planks', boarding: 'stakes', length: 6, bend: 0, height: 1, thickness: 0.22 });
  const tops = new Set(vertices(build(plan, buildShapeWalls).boards).map((v) => Math.round(v[1] * 100)).filter((y) => y > 104));
  assert.ok(tops.size > 8);
  assert.ok(Math.max(...tops) <= (1 + STAKE.over) * 100 + 1);
});

test('older designs say nothing of boarding, covers and heads', () => {
  const text = JSON.stringify(planOf(hut({ boarding: undefined, roof: { family: 'gable', rise: 3 } })).primitive);
  for (const word of ['boarding', 'cover', 'heads']) assert.ok(!text.includes(`"${word}"`), word);
  assert.throws(() => planOf(hut({ boarding: 'bricks' })), /boarding/i);
});

test('boards wear the colour of the boards of their people', () => {
  const [house] = createShapePreset('frostgard-inn-tavern').primitives;
  assert.equal(house.boarding, 'logs');
  assert.equal(house.roof.cover, 'boards');
});
