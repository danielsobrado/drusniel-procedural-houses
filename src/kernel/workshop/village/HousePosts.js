import { beamBetween } from './HouseFacade.js';
import { POST, postBeams, postBraces, underBeams } from './PostLayout.js';

const FOOT = Object.freeze({ size: 0.34, height: 0.24 });
const PIER = Object.freeze({ size: 0.44, course: 0.32 });

/** The place of `[u, v]`, along the wall and out from it, on the ground of an extension. */
function placed({ x0, x1, z0, z1 }, side) {
  if (side === 'front') return ([u, v]) => [x0 + u, z0 + v];
  if (side === 'back') return ([u, v]) => [x0 + u, z1 - v];
  return side === 'right' ? ([u, v]) => [x0 + v, z0 + u] : ([u, v]) => [x1 - v, z0 + u];
}

/** What carries the open storey of an extension: posts on stone feet, or piers under a room of stone, with beams over them. */
export function buildHousePosts(kit, box, { side, width, depth }, posts, { room, stone }) {
  const at = placed(box, side), under = underBeams(box.y1, room), beams = postBeams(width, depth);
  const point = (place, y) => { const [x, z] = at(place); return [x, y, z]; };
  for (const post of posts) {
    const [x, z] = at(post);
    if (stone) {
      const courses = Math.max(2, Math.round((under + 0.3) / PIER.course)), height = (under + 0.3) / courses;
      for (let row = 0; row < courses; row += 1) {
        const size = PIER.size * (row === 0 ? 1.18 : row === courses - 1 ? 1.1 : 1 - (row % 2) * 0.05);
        kit.stone({ width: size, height: height * 0.97, depth: size, position: [x, -0.3 + height * (row + 0.5), z] }, { category: 'quoin', heightRatio: row / courses });
      }
      continue;
    }
    kit.stone({ width: FOOT.size, height: FOOT.height + 0.3, depth: FOOT.size, position: [x, (FOOT.height - 0.3) / 2, z], batter: 0.1 }, { category: 'boulder', heightRatio: 0 });
    kit.add('wood', beamBetween([x, FOOT.height - 0.02, z], [x, under + 0.02, z], POST.size, { taper: 0.06 }));
  }
  const middle = under + POST.beam / 2;
  for (const [from, to] of beams) kit.add('wood', beamBetween(point(from, middle), point(to, middle), POST.beam));
  if (stone) return;
  for (const [post, end] of postBraces(posts, beams)) kit.add('wood', beamBetween(point(post, under - POST.brace), point(end, under + 0.03), 0.1));
}
