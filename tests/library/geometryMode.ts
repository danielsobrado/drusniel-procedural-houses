import type { BufferGeometry } from 'three/webgpu';
import { expect } from 'vitest';
import { createHouseRecipe } from '../../src/library/presets';
import { createProceduralWorkshopComponentParts } from '../../src/kernel/workshop/ProceduralWorkshopComponentParts.js';
import { withGeometryOnly } from '../../src/kernel/workshop/WorkshopGeometryMode.js';

/** A worker builds without materials, and must come to the same geometry. */
export function expectSameGeometry(id: string): void {
  const recipe = createHouseRecipe(id, { ivy: true });
  const dressed = createProceduralWorkshopComponentParts(recipe) as unknown as { geometry: BufferGeometry }[];
  const bare = withGeometryOnly(() => createProceduralWorkshopComponentParts(recipe)) as unknown as { geometry: BufferGeometry }[];
  const plain = (parts: typeof dressed): unknown => parts.map(({ geometry }) =>
    Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, attribute.array])));
  expect(plain(bare)).toEqual(plain(dressed));
}
