import { expect, test } from 'vitest';
import * as THREE from 'three';
import { rayDistance, runsOf } from '../../src/engine/partRay';
import { generateHouse, normalizeHouseRecipe } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';

test('a ray finds the same places as Three.js does', () => {
  const { parts, bounds: { min, max } } = generateHouse(normalizeHouseRecipe(createHouseRecipe('house-cottage')), { components: true });
  const runs = parts.map(runsOf);
  const meshes = parts.map(({ positions, indices }) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  });
  const caster = new THREE.Raycaster();
  let met = 0;
  for (let index = 0; index < 120; index += 1) {
    const turn = index * 2.399;
    const from = new THREE.Vector3(Math.cos(turn) * 14, 1 + (index % 9), Math.sin(turn) * 14);
    const share = (k: number, step: number): number => (min[k] as number) + ((max[k] as number) - (min[k] as number)) * ((index * step) % 1);
    const way = new THREE.Vector3(share(0, 0.37), share(1, 0.61), share(2, 0.83)).sub(from).normalize();
    caster.set(from, way);
    const wanted = meshes.map((mesh) => caster.intersectObject(mesh, false)[0]?.distance ?? Infinity);
    const found = runs.map((run) => rayDistance(run, from.toArray(), way.toArray()));
    const [nearest, mine] = [Math.min(...wanted), Math.min(...found)];
    if (nearest === Infinity) expect(mine).toBe(Infinity);
    else {
      met += 1;
      expect(mine).toBeCloseTo(nearest, 3);
      expect(wanted[found.indexOf(mine)]).toBeCloseTo(nearest, 3);
    }
  }
  expect(met).toBeGreaterThan(60);
}, 30_000);
