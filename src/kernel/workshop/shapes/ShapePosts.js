import { shapeNumber, shapeRecord } from './ShapeValidation.js';
import { placeShapePoint } from './ShapePaths.js';
import { shapeRandom } from './ShapeMesh.js';
import { POST, postBraces } from '../village/PostLayout.js';

const REACH = 32;
const FOOT = Object.freeze({ size: 0.32, height: 0.22 });
const PIER = 0.42;

const points = (value, field, size, most) => {
  if (!Array.isArray(value) || value.length < 1 || value.length > most) throw new Error(`${field} need from 1 to ${most} entries.`);
  return Object.freeze(value.map((entry) => {
    if (!Array.isArray(entry) || entry.length !== size) throw new Error(`${field} are lists of ${size} numbers.`);
    return Object.freeze(entry.map((number) => shapeNumber(number, field, 0, -REACH, REACH)));
  }));
};

/** `{ feet: [[x, z]], beams: [[x, z, x, z]] }` in the frame of the volume. On the ground they stand in place of its walls; a raised volume rests on them. */
export function normalizeShapePosts(value) {
  if (value === undefined) return {};
  const posts = shapeRecord(value, 'Posts');
  return { posts: Object.freeze({ feet: points(posts.feet, 'Post feet', 2, 24), beams: points(posts.beams, 'Post beams', 4, 8) }) };
}

/** A roof on posts, without walls or floor. */
export const isOpenShape = (primitive) => Boolean(primitive.posts) && primitive.elevation < 0.05;

const square = (primitive, [x, z], half) => [[-half, -half], [half, -half], [half, half], [-half, half]].map(([dx, dz]) => placeShapePoint(primitive, [x + dx, z + dz]));

/** What a game needs of it: posts to walk into, and nothing else. */
export function openShapeSemantics(primitive) {
  const feet = primitive.posts.feet.map((foot, index) => ({ id: `${primitive.id}:post-${index}`, footprint: { kind: 'polygon', points: square(primitive, foot, POST.size / 2) } }));
  return {
    collisionSlabs: feet.map(({ id, footprint }) => ({ id, primitiveId: primitive.id, elevation: primitive.elevation, height: primitive.height, thickness: POST.size, footprint, gaps: [] })),
    walkableFloors: [], roomBoundaries: [], portals: [], coverSurfaces: [], stairSockets: [],
    foundationContacts: feet.map(({ id, footprint }) => ({ id: `${id}:contact`, primitiveId: primitive.id, elevation: primitive.elevation, footprint })),
  };
}

function pillar(mesh, primitive, foot, low, high, y0, y1, color) {
  const [a, b] = [square(primitive, foot, low), square(primitive, foot, high)];
  const at = (ring, y) => ring.map(([x, z]) => [x, y, z]);
  const [bottom, top] = [at(a, y0), at(b, y1)];
  mesh.quad(top[3], top[2], top[1], top[0], color);
  mesh.quad(...bottom, color.map((v) => v * 0.7));
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    mesh.quad(bottom[j], bottom[i], top[i], top[j], color);
  }
}

/** Posts on stone feet with their beams and braces; stone piers under a room of stone. */
export function buildShapePosts(plan, meshes, recipe) {
  const p = plan.primitive, { feet, beams } = p.posts, open = isOpenShape(p);
  const top = open ? p.height : p.elevation - POST.floor, under = top - POST.beam, stone = !open && p.surface === 'masonry';
  const tone = (key) => { const v = 0.78 + shapeRandom(recipe.seed, plan.id, 'post', key) * 0.2; return [v, v, v]; };
  const world = ([x, z], y) => { const [wx, wz] = placeShapePoint(p, [x, z]); return [wx, y, wz]; };
  feet.forEach((foot, index) => {
    if (stone) {
      const courses = Math.max(2, Math.round(under / 0.34));
      for (let row = 0; row < courses; row += 1) {
        const half = (PIER / 2) * (row === 0 || row === courses - 1 ? 1.14 : 0.97 + (row % 2) * 0.04);
        pillar(meshes.trim, p, foot, half, half, (under * row) / courses + (row ? 0.008 : -0.2), (under * (row + 1)) / courses - 0.008, tone(`${index}:${row}`));
        if (row) pillar(meshes.trim, p, foot, PIER * 0.44, PIER * 0.44, (under * row) / courses - 0.01, (under * row) / courses + 0.01, [0.5, 0.5, 0.5]);
      }
      return;
    }
    pillar(meshes.trim, p, foot, FOOT.size * 0.54, FOOT.size * 0.46, -0.2, FOOT.height, tone(`${index}:foot`));
    pillar(meshes.inserts, p, foot, POST.size / 2, POST.size * 0.47, FOOT.height - 0.02, under + 0.02, tone(index));
  });
  beams.forEach(([ax, az, bx, bz], index) => meshes.inserts.beam(world([ax, az], top - POST.beam / 2), world([bx, bz], top - POST.beam / 2), POST.beam, POST.beam, tone(`beam-${index}`)));
  if (stone) return;
  const lines = beams.map(([ax, az, bx, bz]) => [[ax, az], [bx, bz]]);
  postBraces(feet, lines).forEach(([foot, end], index) => meshes.inserts.beam(world(foot, under - POST.brace), world(end, under + 0.03), 0.1, 0.1, tone(`brace-${index}`)));
}
