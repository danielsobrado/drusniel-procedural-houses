/**
 * The shape of a village roof, as pure maths.
 *
 * A roof covers an axis-aligned rectangle. In its local frame `a` runs along
 * the ridge and `c` across it; `r` is the normalised distance from the ridge
 * (0) to the eaves edge (1), overhang included. The pitch profile `f(r)` is a
 * straight line blended toward a parabola by `sweep`, which steepens the roof
 * near the ridge and kicks it out flatter at the eaves — the bell-cast of the
 * grass-test village houses. `sag` lowers the ridge toward its middle, and
 * `hip` turns each end into a hipped face whose run is that fraction of the
 * eaves distance.
 *
 * Kept free of three.js so the geometry builders, dormers, chimneys and the
 * tests all agree on one height function.
 */

export function createRoofSurface({
  x0,
  x1,
  z0,
  z1,
  axis = 'x',
  wallTop,
  rise,
  overhang = 0.35,
  endOverhang = overhang,
  sweep = 0,
  sag = 0,
  hip = 0,
  shed = false,
  highOverhang = overhang,
  flip = false,
}) {
  const alongX = axis === 'x';
  const center = [(x0 + x1) / 2, (z0 + z1) / 2];
  // Local basis: (A, up, C) is right-handed, so geometry built in (a, y, c)
  // keeps its winding when placed in the world.
  // `flip` turns it half round, so that a shed roof is high at the other wall.
  const turn = flip ? -1 : 1;
  const alongAxis = alongX ? [turn, 0] : [0, turn];
  const acrossAxis = alongX ? [0, turn] : [-turn, 0];
  const halfSpan = (alongX ? x1 - x0 : z1 - z0) / 2;
  const halfDepth = (alongX ? z1 - z0 : x1 - x0) / 2;
  const eaves = halfDepth + overhang;
  const halfLength = halfSpan + endOverhang;
  const hipRun = shed ? 0 : Math.min(eaves, Math.max(0, hip) * eaves);
  const ridgeHalf = Math.max(0, halfLength - hipRun);
  const blend = Math.min(1, Math.max(0, sweep)) * 0.6;
  // A shed roof runs from its high edge, against a taller wall or over its own, to its low one.
  const high = halfDepth + highOverhang;
  const run = high + eaves;
  const acrossAt = (r) => high - run * r;
  const wallRatio = shed ? (high + halfDepth) / run : halfDepth / eaves;

  const profile = (r) => (1 - blend) * r + blend * (2 * r - r * r);
  const wallProfile = profile(wallRatio);

  function ridgeHeight(a) {
    if (shed) return height(0, a);
    const along = Math.max(-ridgeHalf, Math.min(ridgeHalf, a));
    const t = halfLength > 0 ? along / halfLength : 0;
    return wallTop + rise - sag * Math.max(0, 1 - t * t);
  }

  /** Roof height at ridge distance `r` and along-ridge position `a`. */
  function height(r, a = 0) {
    if (shed) return wallTop + rise * (acrossAt(r) + halfDepth) / (2 * halfDepth);
    const ridge = ridgeHeight(a);
    return ridge - (ridge - wallTop) * profile(r) / wallProfile;
  }

  function toWorld(a, y, c) {
    return [
      center[0] + alongAxis[0] * a + acrossAxis[0] * c,
      y,
      center[1] + alongAxis[1] * a + acrossAxis[1] * c,
    ];
  }

  function toLocal(x, z) {
    const dx = x - center[0];
    const dz = z - center[1];
    return {
      a: dx * alongAxis[0] + dz * alongAxis[1],
      c: dx * acrossAxis[0] + dz * acrossAxis[1],
    };
  }

  /** Normalised ridge distance of a local point, accounting for hipped ends. */
  function ridgeDistance(a, c) {
    if (shed) return (high - c) / run;
    const side = Math.abs(c) / eaves;
    const end = hipRun > 0 ? Math.max(0, Math.abs(a) - ridgeHalf) / hipRun : 0;
    return Math.max(side, end);
  }

  /** Height of the roof surface above a world point, or null outside it. */
  function heightAt(x, z) {
    const dx = x - center[0], dz = z - center[1];
    const a = dx * alongAxis[0] + dz * alongAxis[1], c = dx * acrossAxis[0] + dz * acrossAxis[1];
    if (Math.abs(a) > halfLength || c < -eaves || c > (shed ? high : eaves)) return null;
    const r = ridgeDistance(a, c);
    return r > 1 ? null : height(r, a);
  }

  /** Ridge distance at which the surface reaches `y` on the side faces. */
  function distanceAtHeight(y, a = 0) {
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < 24; iteration += 1) {
      const middle = (low + high) / 2;
      if (height(middle, a) > y) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  return Object.freeze({
    axis,
    shed,
    acrossAt,
    run,
    leaning: shed && highOverhang < overhang,
    alongAxis,
    acrossAxis,
    center,
    wallTop,
    rise,
    halfSpan,
    halfDepth,
    halfLength,
    eaves,
    hipRun,
    ridgeHalf,
    wallRatio,
    sweep,
    sag,
    height,
    ridgeHeight,
    toWorld,
    toLocal,
    heightAt,
    ridgeDistance,
    distanceAtHeight,
  });
}
