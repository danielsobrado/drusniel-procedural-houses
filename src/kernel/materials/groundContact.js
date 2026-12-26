import * as THREE from 'three/webgpu';
import { exp, float, mix, positionWorld, smoothstep, texture, uv, vec3 } from 'three/tsl';
import { NOISE, planarNoise } from './houseNoise.js';

/** Metres that the brightest value of a contact map stands for. */
export const CONTACT_REACH = 1.6;
const SHADE = 0.72, SHADE_REACH = 0.24;

/** The strip of ground at a foot: shaded, for less of the sky gets there, and earthy, for rain drips and splashes on it. */
export function createContactMaterial(map, weather) {
  const material = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 1, metalness: 0 });
  const away = texture(map, uv()).r.mul(CONTACT_REACH);
  const at = positionWorld.xz;
  const rough = planarNoise(NOISE.fbm, at.mul(0.9)).sub(0.5), patch = planarNoise(NOISE.patch, at.mul(0.5)).sub(0.5);
  const uneven = away.add(rough.mul(0.3)).add(patch.mul(0.35));
  const shade = exp(away.div(-SHADE_REACH)).mul(SHADE);
  const earth = smoothstep(0.62, 0.08, uneven).mul(0.8).mul(weather.snow.oneMinus().max(0.12)).mul(weather.soil.min(1));
  // Earth laid under shade, as one colour and how much of the ground it hides.
  const hidden = earth.oneMinus().mul(shade.oneMinus()).oneMinus();
  const soil = weather.soilColor.mul(rough.mul(0.7).add(0.95)).mul(mix(float(1), float(0.6), weather.wet));
  material.colorNode = mix(vec3(0), soil, earth.mul(shade.oneMinus()).div(hidden.max(1e-3)));
  material.opacityNode = hidden.mul(smoothstep(CONTACT_REACH, CONTACT_REACH * 0.7, away));
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -4;
  return material;
}
