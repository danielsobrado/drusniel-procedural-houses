import { shapeRandom } from './ShapeMesh.js';

const GREENS = [[0.085, 0.125, 0.028], [0.1, 0.135, 0.033], [0.115, 0.13, 0.04], [0.078, 0.118, 0.027]];
const CAPS = [[0.42, 0.09, 0.05], [0.5, 0.36, 0.2]];

/** What a sod is coloured like, before weather. */
export function shapeTurfTone(recipe, plan, key) {
  const random = (lane) => shapeRandom(recipe.seed, plan.id, `turf-${lane}`, key), value = 0.9 + random('value') * 0.2;
  return GREENS[Math.floor(random('green') * GREENS.length)].map((v) => v * value);
}

/** Grass that stands on a sod, and now and then a toadstool. */
export function addShapeTurfGrowth(mesh, surface, recipe, plan, { key, u0, u1, t0, t1 }) {
  const random = (lane) => shapeRandom(recipe.seed, plan.id, `growth-${lane}`, key);
  for (let i = 0; i < 5; i += 1) {
    const root = surface.point(u0 + (u1 - u0) * random(`u${i}`), t0 + (t1 - t0) * random(`t${i}`), 0.08), high = 0.1 + random(`h${i}`) * 0.17, turn = random(`a${i}`) * Math.PI * 2;
    const [c, s] = [Math.cos(turn), Math.sin(turn)], tint = shapeTurfTone(recipe, plan, `${key}:${i}`).map((v) => v * 1.25);
    for (const lean of [-0.4, 0.3]) mesh.triangle([root[0] - c * 0.02, root[1], root[2] - s * 0.02], [root[0] + c * 0.02, root[1], root[2] + s * 0.02], [root[0] - s * high * lean, root[1] + high, root[2] + c * high * lean], tint);
  }
  if (random('cap') > 0.05) return;
  const [x, y, z] = surface.point((u0 + u1) / 2, (t0 + t1) / 2, 0.08), r = 0.09 + random('size') * 0.13, color = CAPS[random('kind') < 0.6 ? 0 : 1], sides = 8;
  const at = (k, away, up) => [x + Math.sin((k / sides) * Math.PI * 2) * away, y + up, z + Math.cos((k / sides) * Math.PI * 2) * away];
  for (let k = 0; k < sides; k += 1) {
    mesh.quad(at(k, r * 0.3, 0), at(k + 1, r * 0.3, 0), at(k + 1, r * 0.25, r), at(k, r * 0.25, r), [0.5, 0.45, 0.34]);
    mesh.quad(at(k, r, r * 0.9), at(k + 1, r, r * 0.9), at(k + 1, r * 0.6, r * 1.45), at(k, r * 0.6, r * 1.45), color);
    mesh.triangle(at(k, r * 0.6, r * 1.45), at(k + 1, r * 0.6, r * 1.45), [x, y + r * 1.6, z], color.map((v) => v * 1.1));
  }
}
