import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalView, positionLocal, positionViewDirection, smoothstep, varying, vec3 } from 'three/tsl';

/**
 * Ice that hangs from an eave. `hang` holds how far a vertex is below its root, and the snow from which its icicle grows;
 * without snow nothing of it is drawn.
 */
export function createIceMaterial(weather) {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.16, metalness: 0 });
  const hang = attribute('hang', 'vec2');
  const grown = smoothstep(hang.y, hang.y.add(0.35), weather.snow);
  // Only the height changes, which copies of a house turned any way have in common.
  material.positionNode = positionLocal.add(vec3(0, hang.x.mul(grown.oneMinus()), 0));
  material.maskNode = varying(grown).greaterThan(0.03);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  material.colorNode = mix(vec3(0.5, 0.63, 0.72), vec3(0.88, 0.94, 0.97), rim.mul(0.75).add(float(0.15)));
  return material;
}
