import assert from 'node:assert/strict';
import { test } from 'vitest';
import { stackOnFooting } from '../../src/kernel/workshop/ProceduralWorkshopCoursePacker.js';
import { createRandom } from '../../src/kernel/workshop/ProceduralRandom.js';
import { wornStone } from '../../src/kernel/workshop/WornStoneGeometry.js';

const half = [0.25, 0.15, 0.13];
const [x, y] = half;
const stone = (changes = {}) => wornStone({
  corners: [[-x, -y], [x, -y], [x, y], [-x, y]], depth: half[2] * 2, position: [0, 0, 0], rotation: [0, 0, 0], seed: 7, index: 1, ...changes,
});

test('a worn stone stays in the block it was cut from, closed and facing out', () => {
  for (let index = 0; index < 300; index += 1) {
    const { geometry, shade } = stone({ index });
    const { array, count } = geometry.getAttribute('position');
    assert.equal(shade.length, count);
    let volume = 0;
    for (let at = 0; at < array.length; at += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = array.subarray(at, at + 9);
      volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    }
    // It wavers by 7 mm at most, and its borders are frayed by 4.
    array.forEach((value, at) => assert.ok(Math.abs(value) <= half[at % 3] + 0.0115, `stone ${index} at ${value}`));
    const whole = x * y * half[2] * 8;
    assert.ok(volume > whole * 0.7 && volume < whole * 1.02, `stone ${index} keeps ${volume / whole}`);
  }
});

test('a wall set aside leaves its stones as they were', () => {
  const [here, there] = [0, 2].map((aside) => stone({ position: [aside, 1, 0.5], rotation: [0, Math.PI / 2 + 0.006, 0] }).geometry.getAttribute('position').array);
  here.forEach((value, at) => assert.ok(Math.abs(there[at] - (at % 3 === 0 ? 2 : 0) - value) < 1e-5));
});

test('courses on a footing fill the wall, the first showing most of a course over the ground', () => {
  const courses = stackOnFooting(2.6, 0.31, createRandom(3), 0.35);
  assert.ok(courses[0].height - 0.35 > 0.31 * 0.8);
  let top = 0;
  for (const course of courses) {
    assert.ok(Math.abs(course.y - course.height / 2 - top) < 1e-9);
    top += course.height;
  }
  assert.ok(Math.abs(top - 2.6) < 1e-9);
});

test('a bedded block can thin edge samples while keeping its dressed faces', () => {
  const joints = { x: true, up: true, down: true };
  const fine = stone({ joints }), normal = stone({ joints, edgeStep: 0.11 });
  assert.ok(normal.shade.length < fine.shade.length);
  assert.ok(normal.geometry.attributes.position.array.every(Number.isFinite));
  for (const block of [normal, fine]) block.geometry.computeBoundingBox();
  assert.ok(normal.geometry.boundingBox.min.distanceTo(fine.geometry.boundingBox.min) < 0.012);
  assert.ok(normal.geometry.boundingBox.max.distanceTo(fine.geometry.boundingBox.max) < 0.012);
});
