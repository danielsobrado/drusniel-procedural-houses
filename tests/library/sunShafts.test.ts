import { Color, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { generateHouse } from '../../src/library/index';
import { createHouseWalkMap } from '../../src/library/collision';
import { createHouseRecipe } from '../../src/library/presets';
import { createSunShafts, shaftUniforms, type ShaftSource } from '../../src/library/three/sunShafts';

const mesh = generateHouse(createHouseRecipe('zuraldi-inn-tavern', { seed: 7 }), { interior: true });
const interior = mesh.interior!;
const source: ShaftSource = { interior, walk: createHouseWalkMap(mesh), x: 40, z: -15, yaw: 0.8 };
const sun = { from: new Vector3(-0.4, 0.5, 0.75).normalize(), color: new Color(1, 1, 1), power: 3.4 };

/** A place in a room, in the world. */
function eyeIn({ floor, middle: [x, z] }: (typeof interior.rooms)[number]) {
  const [cos, sin] = [Math.cos(source.yaw), Math.sin(source.yaw)];
  return { x: source.x + x * cos + z * sin, y: floor + 1.6, z: source.z - x * sin + z * cos };
}

test('who stands in a room pays for the beams of that storey alone, and sees all of them from the street again', () => {
  const shafts = createSunShafts();
  const { count, beams } = shaftUniforms(shafts) as unknown as { count: { value: number }; beams: { array: { y: number }[] } };
  const all = shafts.aim(source, sun);
  expect(all).toBeGreaterThan(1);
  const storeys = new Set(interior.rooms.map(({ floor }) => Math.round(floor)));
  expect(storeys.size).toBeGreaterThan(1);
  for (const room of interior.rooms) {
    shafts.see(eyeIn(room));
    expect(count.value).toBeLessThanOrEqual(8);
    for (let i = 0; i < count.value; i += 1) {
      const { y } = beams.array[i * 4]!;
      expect(y > room.floor - 0.9 && y < room.ceiling + 1.5, `${y} from ${room.floor}`).toBe(true);
    }
  }
  shafts.see({ x: source.x + 60, y: 1.7, z: source.z });
  expect(count.value).toBe(all);
  shafts.clear();
  shafts.see(eyeIn(interior.rooms[0]!));
  expect(count.value).toBe(0);
});

test('a sun behind clouds draws fewer beams', () => {
  const shafts = createSunShafts();
  expect(shafts.aim(source, { ...sun, power: 1.1 })).toBeLessThanOrEqual(3);
});

test('a house on a hill has the beams it has in the plain, as much higher as it stands', () => {
  const [plain, hill] = [createSunShafts(), createSunShafts()];
  const beamsOf = (shafts: ReturnType<typeof createSunShafts>) => (shaftUniforms(shafts) as unknown as { beams: { array: { y: number }[] } }).beams.array;
  expect(hill.aim({ ...source, y: 3 }, sun)).toBe(plain.aim(source, sun));
  expect(beamsOf(hill)[0]!.y).toBeCloseTo(beamsOf(plain)[0]!.y + 3, 4);
  const room = interior.rooms[0]!;
  const eye = eyeIn(room);
  plain.see(eye);
  hill.see({ ...eye, y: eye.y + 3 });
  expect((shaftUniforms(hill) as unknown as { count: { value: number } }).count.value).toBe((shaftUniforms(plain) as unknown as { count: { value: number } }).count.value);
});
