import { r2, volume } from './ShapeCityParts.js';

/** Things that stand about, as one shape of a blueprint, in the frame of whatever they belong to. */
export const fittings = (id, label, items, at = [0, 0], rotation = 0) => ({ kind: 'fittings', id, label, position: at, ...(rotation ? { rotation } : {}), items });

/** One thing or several of a kind: `each('pig', [[x, z, turn], …], { size })`. */
export const each = (is, places, more = {}) => places.map(([x, z, turn = 0]) => ({ is, at: [r2(x), r2(z)], ...(turn ? { turn } : {}), ...more }));

/** Four posts under the corners of a house that is lifted off the ground, and the beams it lies on. */
function stood(w, d) {
  const [x, z] = [r2(w / 2 - 0.2), r2(d / 2 - 0.2)];
  return { feet: [[-x, -z], [x, -z], [x, z], [-x, z]], beams: [[-x, -z, x, -z], [-x, z, x, z], [-x, -z, -x, z], [x, -z, x, z]] };
}

/** A house at its own size, whatever scale its people build at. A lifted one stands on posts. */
export function dwelling(st, id, label, o) {
  const made = volume({ ...st, scale: 1, details: ['windows'] }, id, label, { corner: 0.12, base: null, chimney: false, windowBoxes: false, taper: 1, thickness: 0.2, decorate: false, ...o });
  return (o.elevation ?? 0) > 0.05 && o.posts !== false ? { ...made, posts: stood(o.w, o.d) } : made;
}
