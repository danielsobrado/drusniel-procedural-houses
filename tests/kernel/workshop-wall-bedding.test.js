import assert from 'node:assert/strict';
import { test } from 'vitest';
import * as THREE from 'three/webgpu';

import { BED_RECESS, buildWallCourses } from '../../src/kernel/workshop/ProceduralWorkshopMasonry.js';

const recipe = { seed: 7, detail: 1, archetype: 'house', width: 6, depth: 0.42, height: 3.2 };
const door = { centerX: 0.6, bottom: 0, width: 1.2, springHeight: 1.8, radius: 0.6, rectangular: false };
const boxOf = (geometry) => new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position'));

test('a house wall is bedded in mortar behind its stones, open at its door', () => {
  const bedding = [];
  const stones = buildWallCourses(recipe, { openings: [door], bedding });
  assert.ok(stones.length > 20 && bedding.length > 0);
  const beds = bedding.map(boxOf);

  // The bed fills the wall face but the doorway: probe a grid of points on the wall plane.
  for (let x = -2.9; x <= 2.9; x += 0.1) {
    for (let y = 0.05; y <= 3.15; y += 0.1) {
      const inDoor = Math.abs(x - door.centerX) < door.width / 2 - 0.05 && y < door.springHeight - 0.2;
      const bedded = beds.some((box) => x >= box.min.x && x <= box.max.x && y >= box.min.y && y <= box.max.y);
      if (inDoor) assert.ok(!bedded, `mortar plugs the door at ${x.toFixed(1)}, ${y.toFixed(1)}`);
      else if (Math.abs(x - door.centerX) > door.width / 2 + 0.25 || y > door.springHeight + door.radius + 0.4) {
        assert.ok(bedded, `a hole through the wall at ${x.toFixed(1)}, ${y.toFixed(1)}`);
      }
    }
  }
  // Recessed into the joints from both faces, so it never covers a stone face.
  for (const box of beds) {
    assert.ok(box.max.z <= recipe.depth / 2 - BED_RECESS + 0.005 && box.min.z >= -recipe.depth / 2 + BED_RECESS - 0.005);
  }
  // Without a bed asked for, the courses are unchanged.
  assert.equal(buildWallCourses(recipe, { openings: [door] }).length, stones.length);
});

test('the bed stands back from every end of the stones, so that it never shares a face with them', () => {
  const window = { centerX: -1.6, bottom: 1, width: 0.9, springHeight: 1, radius: 0, rectangular: true };
  const bedsOf = (options) => {
    const bedding = [];
    const stones = buildWallCourses(recipe, { openings: [door, window], bedding, ...options });
    return { stones: stones.map(boxOf), beds: bedding.map(boxOf) };
  };
  const { stones, beds } = bedsOf();
  for (const { centerX, width, bottom } of [door, window]) {
    const y = bottom + 0.5, beside = beds.filter((box) => box.min.y < y && box.max.y > y);
    const left = Math.max(...beside.filter((box) => box.max.x < centerX).map((box) => box.max.x));
    const right = Math.min(...beside.filter((box) => box.min.x > centerX).map((box) => box.min.x));
    assert.ok(left <= centerX - width / 2 - BED_RECESS + 1e-3, `left jamb at ${left.toFixed(3)}`);
    assert.ok(right >= centerX + width / 2 + BED_RECESS - 1e-3, `right jamb at ${right.toFixed(3)}`);
  }
  // Under a sill and over a head it stands back from the stones as well.
  const over = (boxes) => boxes.filter((box) => box.min.x < window.centerX && box.max.x > window.centerX);
  const middle = window.bottom + window.springHeight / 2;
  const below = (boxes) => Math.max(...over(boxes).map((box) => box.max.y).filter((y) => y < middle));
  const above = (boxes) => Math.min(...over(boxes).map((box) => box.min.y).filter((y) => y > middle));
  assert.ok(below(stones) - below(beds) > BED_RECESS / 2, 'sill');
  assert.ok(above(beds) - above(stones) > BED_RECESS / 2, 'head');
  // A free end is set back; one that another wall covers reaches it.
  const reach = (list) => Math.max(...list.map((box) => box.max.x));
  assert.ok(Math.abs(reach(beds) - (recipe.width / 2 - BED_RECESS)) < 1e-3);
  assert.ok(Math.abs(reach(bedsOf({ butted: true }).beds) - recipe.width / 2) < 1e-3);
});
