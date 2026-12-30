import { windowHarvest } from './WindowHarvest.js';
import { craft } from '../../craft/settings.generated.js';
import { shapeRandom } from './ShapeMesh.js';

const { flowers, spacing, trailLength, leafSize, petalReach, maxPlants } = craft.planter;

/** A stem crosses the rim before its leaves hang down the outside. */
function trail(mesh, surface, u, top, offset, length, side) {
  const at = (t, du = 0, depth = 0) => surface.point(u + du + side * t * 0.065, top + 0.042 - t * length, offset + 0.046 + depth);
  mesh.beam(surface.point(u, top + 0.02, offset - 0.105), at(0), 0.012, 0.012, [0.06, 0.22, 0.04]);
  mesh.beam(at(0), at(1), 0.012, 0.012, [0.06, 0.22, 0.04]);
  for (let i = 0; i < 7; i++) {
    const t = i / 7, spread = (i % 2 ? -1 : 1) * leafSize * (1 - t * 0.55);
    const base = at(t), tip = at(t + 0.25, spread, 0.04);
    mesh.triangle(base, at(t, spread * 0.68, 0.012), tip, [0.17, 0.37, 0.045]);
    mesh.triangle(base, tip, at(t + 0.31, spread * 0.38, 0.008), [0.085, 0.26, 0.035]);
  }
}

/** Folded leaves fill the planter while keyed blossoms retain their colors through edits. */
export function buildShapeWindowGarden(mesh, surface, options) {
  const { seed, id, opening, a, width, top, offset } = options;
  const harvest = windowHarvest(mesh, surface, options);
  const count = Math.min(maxPlants, Math.max(4, Math.ceil(width / spacing)));
  for (let i = 0; i < count; i++) {
    const random = (key) => shapeRandom(seed, id, 'window-garden', `${opening.id}:${i}:${key}`);
    const u = a + 0.08 + (width - 0.16) * (i + 0.25 + random('spacing') * 0.5) / count;
    const y = top + 0.1 + random('height') * 0.13, depth = offset - 0.055 - random('depth') * 0.112;
    if (i === 1 || (count > 6 && i === count - 2)) {
      trail(mesh, surface, u, top, offset, trailLength * (0.65 + random('trail') * 0.65), i === 1 ? 1 : -1);
    }
    const stem = surface.point(u, top - 0.025, depth), head = surface.point(u, y, depth);
    mesh.beam(stem, head, 0.009, 0.009, [0.055, 0.22, 0.04]);
    for (let leaf = 0; leaf < 4; leaf++) {
      const angle = leaf * Math.PI / 2 + random('leaf-turn') * Math.PI;
      const baseY = top + 0.035 + (leaf % 2) * 0.025;
      const du = Math.cos(angle) * leafSize, dd = Math.sin(angle) * leafSize;
      const base = surface.point(u, baseY, depth), tip = surface.point(u + du, baseY + 0.065, depth + dd);
      const mid = surface.point(u + du * 0.52, baseY + 0.07, depth + dd * 0.52);
      const left = surface.point(u + du * 0.48 - dd * 0.38, baseY + 0.045, depth + dd * 0.48 + du * 0.38);
      const right = surface.point(u + du * 0.48 + dd * 0.38, baseY + 0.045, depth + dd * 0.48 - du * 0.38);
      const tint = [0.08 + random('leaf-color') * 0.04, 0.27 + random('leaf-color') * 0.08, 0.045];
      for (const points of [[base, left, mid], [left, tip, mid], [tip, right, mid], [right, base, mid]])
        mesh.triangle(...points, tint);
    }
    if (harvest || random('blossom') > 0.7) continue;
    const group = Math.floor(i / 3);
    const tint = flowers[Math.floor(shapeRandom(seed, id, 'window-garden-group', `${opening.id}:${group}`) * flowers.length)];
    const radius = petalReach * (0.86 + random('size') * 0.41);
    const tilt = 0.58 + 0.34 * random('tilt');
    const point = (angle) => surface.point(u + Math.cos(angle) * radius, y + 0.012 + Math.sin(angle) * radius * tilt, depth + 0.018 - Math.sin(angle) * radius * (1 - tilt * 0.55));
    for (let petal = 0; petal < 5; petal++) {
      const angle = petal * Math.PI * 2 / 5;
      const petals = [point(angle + 0.5), point(angle - 0.5)];
      mesh.triangle(head, ...(surface.clockwise ? petals : petals.toReversed()), tint);
    }
  }
}
