import { craft } from '../../craft/settings.generated.js';

export const TILES_PER_ROOF = craft.courses.perRoof;

/** Count staggered half tiles before allocating geometry. A face always gets complete rows. */
export function roofCourses(faces, length, used) {
  const { width, exposure, perHouse, maxScale } = craft.courses;
  const budget = Math.min(TILES_PER_ROOF, perHouse - used);
  if (budget <= 0) return null;
  const estimate = faces.reduce((sum, face) =>
    sum + Math.ceil(length / exposure) * Math.ceil(face.span(0.5) / width), 0);
  let scale = Math.max(1, Math.sqrt(estimate / budget));
  while (scale <= maxScale) {
    const rows = Math.max(3, Math.round(length / (exposure * scale)));
    const tileWidth = width * scale;
    let total = 0;
    for (const face of faces) {
      for (let row = 0; row < rows; row++) {
        total += Math.max(1, Math.round(face.span((row + 0.5) / rows) / tileWidth)) + row % 2;
      }
    }
    if (total <= budget) return { rows, width: tileWidth, total };
    scale *= Math.max(1.025, Math.sqrt(total / budget));
  }
  return null;
}
