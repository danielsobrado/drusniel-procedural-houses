import { attribute, float, normalLocal, positionLocal, select, uniform, vec3 } from 'three/tsl';

/** Middle of the stone, and the seconds it waits. */
export const STONE_PIVOT_ATTRIBUTE = 'stonePivot';
/** From where it comes, beside its place, and how large it is there. */
export const STONE_FROM_ATTRIBUTE = 'stoneFrom';
/** Seconds one stone is on its way. */
export const STONE_TRAVEL = 0.22;
/** How far it goes past its place before it lies still, as a share of the way. */
const PAST = 1.2;
/** Lean of a stone on its way, metres per metre. */
const LEAN = 0.5;

/** Draws the filling in from its faces while stones move, or it would stand before them: metres, in `userData.stoneDepth`. */
export function sinkFilling(material) {
  const depth = uniform(0).onObjectUpdate(({ object }) => object.userData.stoneDepth ?? 0);
  material.positionNode = positionLocal.sub(normalLocal.mul(depth));
  return material;
}

/** Share of the way behind it at a share of the time; a little more than all of it just before the end. */
export function stoneWay(time) {
  const left = 1 - Math.min(1, Math.max(0, time));
  return 1 - left * left * ((PAST + 1) * left - PAST);
}

/** Lets every stone of a wall go to its place by itself. The age is that of the object it is drawn for, in `userData.stoneAge`. */
export function moveStones(material) {
  const age = uniform(1e3).onObjectUpdate(({ object }) => object.userData.stoneAge ?? 1e3);
  const pivot = attribute(STONE_PIVOT_ATTRIBUTE, 'vec4');
  const from = attribute(STONE_FROM_ATTRIBUTE, 'vec4');
  const time = age.sub(pivot.w).div(STONE_TRAVEL).clamp(0, 1);
  const left = time.oneMinus();
  const away = left.mul(left).mul(left.mul(PAST + 1).sub(PAST));
  const beside = positionLocal.sub(pivot.xyz);
  const lean = vec3(0, beside.x.add(beside.z).mul(from.x.add(from.z)).mul(LEAN).mul(away), 0);
  const moved = pivot.xyz.add(beside.add(lean).mul(float(1).sub(from.w.oneMinus().mul(away)))).add(from.xyz.mul(away));
  // What lies still is exactly where it was built.
  material.positionNode = select(time.greaterThanEqual(1), positionLocal, moved);
  return material;
}
