import { craft } from './settings.generated.js';
import { clamp, noise, seedOf } from './finish.js';
import { detailedEnvelope } from './Weathering.js';

const c = craft.character;

// A repair follows several courses. Offset the seam on each row to break up the patch edge.
export function repairField(recipe, id, age) {
  if (!detailedEnvelope(recipe) || age <= 0) return () => 0;
  const seed = seedOf(recipe.seed, id, 'repairs');
  const threshold = clamp(age) * c.repairGain;
  return (distance, row) => {
    const column = Math.floor(distance / c.repairWidth + (row % 2) * 0.22);
    const batch = Math.floor((row + (column & 1)) / c.repairRows);
    const sample = noise(seed, column, batch);
    return sample < threshold ? c.repairGain * (1 - 0.45 * sample / threshold) : 0;
  };
}

/** A single forged crest per eligible ridge, seated in the cap at a visible end. */
export function ridgeCrest(mesh, recipe, id, a, b, hidden = () => false) {
  const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (!detailedEnvelope(recipe) || length < c.ridgeMin) return;
  const style = noise(recipe.context?.region ?? recipe.seed, recipe.context?.use ?? id, 'crest');
  const h = c.finialHeight * (0.78 + 0.32 * noise(recipe.seed, id, 'height'));
  const gauge = c.finialGauge;
  const dx = (b[0] - a[0]) / length, dz = (b[2] - a[2]) / length;
  for (const end of style < 0.5 ? [a, b] : [b, a]) {
    const point = (u, v) => [end[0] - dz * u * h, end[1] + v * h, end[2] + dx * u * h];
    const foot = point(0, 0), neck = point(0, 0.43), tip = point(0, 1);
    const arms = [-1, 1].map(side => point(side * 0.24, 0.7));
    if ([foot, neck, tip, ...arms].some(p => hidden([p]))) continue;
    const iron = [0.74, 0.8, 0.84], gilt = [1.32, 0.92, 0.48];
    mesh.beam(foot, neck, gauge * 1.6, gauge * 1.6, iron);
    mesh.beam(point(0, 0.29), neck, gauge * 2.4, gauge * 2.4, gilt);
    for (const [index, arm] of arms.entries()) {
      mesh.beam(neck, arm, gauge, gauge, iron);
      mesh.beam(arm, style < 0.5 ? tip : point((index * 2 - 1) * 0.17, 0.92), gauge, gauge, gilt);
    }
    if (style >= 0.5) mesh.beam(neck, tip, gauge, gauge, iron);
    return;
  }
}
