import { expect, test } from 'vitest';
import { approach } from '../../src/engine/approach';
import { Groves, groveTrees } from '../../src/engine/Groves';
import { Woodland } from '../../src/engine/Woodland';
import { LAB } from '../../src/config/labConfig';

test('a side entrance has an open approach along its normal, including the bend', () => {
  const path = approach([{ x: 4, z: 1, outX: 1, outZ: 0 }], 0, 12);
  expect(path.clear(5, 1)).toBe(true);
  expect(path.clear(3, 1)).toBe(false);
  expect(path.clear(5, 3)).toBe(false);
  expect(path.clear(26, 1 - LAB.approach.bend)).toBe(true);
  const points: number[][] = [];
  path.paint({
    beginPath() {}, stroke() {},
    moveTo(x: number, z: number) { points.push([x, z]); },
    lineTo(x: number, z: number) { points.push([x, z]); }
  } as CanvasRenderingContext2D);
  expect(points.slice(0, -1).every(([x, z]) => path.clear(x!, z!))).toBe(true);
});

test('a front door takes priority and an unknown entrance uses the front extent', () => {
  const path = approach([{ x: 1, z: -4, outX: 0, outZ: -1 }, { x: 3, z: 2, outX: 0, outZ: 1 }], 0, 7);
  expect(path.clear(3, 3)).toBe(true);
  expect(path.clear(1, -5)).toBe(false);
  expect(approach([], -3, 4).clear(-3, 5)).toBe(true);
});

test('the woodland is one bounded, deterministic mesh that stays outside the house', () => {
  const a = new Woodland(), b = new Woodland();
  const positions = a.mesh.geometry.getAttribute('position');
  expect(a.mesh.geometry.index!.count / 3).toBeLessThan(8000);
  expect(positions.array).toEqual(b.mesh.geometry.getAttribute('position').array);
  expect(a.mesh.visible).toBe(false);
  a.setLook(true, 0.5, 25);
  expect(a.mesh.visible).toBe(true);
  expect(a.mesh.castShadow).toBe(false);
  let nearest = Infinity;
  for (let i = 0; i < positions.count; i++) nearest = Math.min(nearest, Math.hypot(positions.getX(i), positions.getZ(i)));
  expect(nearest * a.mesh.scale.x).toBeGreaterThan(25);
  a.setLook(false, 0, 12);
  expect(a.mesh.visible).toBe(false);
  a.dispose();
  b.dispose();
});

test('the groves stand still in one draw call, clear of the house and in the colours of the palette', () => {
  const trees = groveTrees();
  expect(groveTrees()).toEqual(trees);
  for (let i = 0; i < trees.length; i += 4) expect(Math.hypot(trees[i]!, trees[i + 1]!)).toBeGreaterThan(27);
  const groves = new Groves();
  const position = groves.mesh.geometry.getAttribute('position');
  expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
  expect(position.count / 3 * trees.length / 4).toBeLessThan(450_000);
  expect(groves.mesh.visible).toBe(false);
  groves.setLook(true, 0, 1, LAB.palettes.hearth);
  expect(groves.mesh.visible).toBe(true);
  groves.dispose();
});
