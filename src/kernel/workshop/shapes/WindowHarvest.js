import { craft } from '../../craft/settings.generated.js';
import { noise } from '../../craft/finish.js';

const { harvestDrop, harvestWidth, kitchenTrades, pantryChance, homeChance, fruit } = craft.character;
const flax = craft.profiles.ochre;

/** A string of drying fruit tied around a planter rim, in the planter's own frame. */
export function windowHarvest(mesh, surface, { seed, id, opening, variant, a, width, top, offset }) {
  if (!craft.groups.envelope || width < harvestWidth || top < harvestDrop + 0.1) return false;
  const kitchen = kitchenTrades.includes(variant);
  const choice = noise(seed, id, opening.id, 'harvest');
  if (noise(seed, id, opening.id, 'pantry') > (kitchen ? pantryChance : homeChance)) return false;
  const center = a + width * (noise(seed, id, opening.id, 'tie') < 0.5 ? 0.34 : 0.66);
  const at = (x, y, d) => surface.point(center + x, top + y, offset + d);
  const knot = at(0, 0.012, 0.058);
  mesh.beam(at(0, -0.03, -0.12), knot, 0.014, 0.014, flax);
  mesh.beam(knot, at(0, -harvestDrop * 0.83, 0.058), 0.011, 0.011, flax);
  const tint = fruit[Math.floor(choice * fruit.length)];
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? -1 : 1;
    const y = -harvestDrop * (0.12 + i * 0.13);
    const root = at(0, y, 0.058), tip = at(side * 0.055, y - harvestDrop * 0.23, 0.082);
    const x = side * 0.026, mid = y - harvestDrop * 0.095;
    const ring = [at(x + 0.024, mid, 0.07), at(x, mid, 0.046),
      at(x - 0.024, mid, 0.07), at(x, mid, 0.094)];
    if (surface.clockwise === false) ring.reverse();
    for (let j = 0; j < ring.length; j++) {
      const next = ring[(j + 1) % ring.length];
      mesh.triangle(root, ring[j], next, tint);
      mesh.triangle(tip, next, ring[j], tint);
    }
  }
  return true;
}
