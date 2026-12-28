import { cameraPosition, float, max, mix, normalize, positionWorld, reflect, smoothstep, transformDirection, cameraViewMatrix, vec2, vec3, vertexColor, dot } from 'three/tsl';
import { NOISE, planarNoise } from './houseNoise.js';

/** Murky water lit by the sky: peat brown in the deep, duckweed where it stands, ice when it snows. */
const DEEP = vec3(0.016, 0.02, 0.011), SHALLOW = vec3(0.05, 0.047, 0.02), WEED = vec3(0.075, 0.115, 0.022);
const HIGH = vec3(0.11, 0.145, 0.17), LOW = vec3(0.17, 0.19, 0.18), ICE = vec3(0.62, 0.71, 0.76);
/** Metres between two looks at the ripples, and how steep they are. */
const STEP = 0.12, STEEP = 0.022;

/** @param {object} weather uniforms from createHouseWeather. The red of a vertex tells how still the water stands: 1 for a pool, less for a stream. */
export function gradeWater(material, weather) {
  const at = positionWorld.xz, still = vertexColor().r;
  const ripple = (point) => planarNoise(NOISE.fbm, point.mul(1.15)).add(planarNoise(NOISE.patch, point.mul(0.42)).mul(1.4));
  const here = ripple(at);
  const slope = vec2(ripple(at.add(vec2(STEP, 0))).sub(here), ripple(at.add(vec2(0, STEP))).sub(here)).mul(STEEP / STEP);
  const frozen = smoothstep(0.1, 0.6, weather.snow);
  const normal = normalize(vec3(slope.x.negate(), float(1).add(frozen.mul(6)), slope.y.negate()));
  const grown = planarNoise(NOISE.patch, at.mul(0.21)).mul(0.72).add(planarNoise(NOISE.fbm, at.mul(0.9)).mul(0.3)).add(planarNoise(NOISE.grit, at.mul(7)).mul(0.1));
  const weed = smoothstep(0.6, 0.68, grown).mul(smoothstep(0.5, 0.9, still)).mul(frozen.oneMinus());
  const water = mix(DEEP, SHALLOW, planarNoise(NOISE.patch, at.mul(0.13).add(7)));
  const fleck = planarNoise(NOISE.grit, at.mul(16)).mul(0.9).add(0.5);
  const sight = normalize(positionWorld.sub(cameraPosition));
  const grazing = max(dot(sight.negate(), normal), 0).oneMinus();
  const sky = mix(LOW, HIGH, smoothstep(0.1, 0.9, reflect(sight, normal).y)).mul(grazing.pow(3).mul(0.75).add(0.05)).mul(weather.dusk.mul(0.85).oneMinus());
  material.vertexColors = false;
  material.colorNode = mix(mix(water, WEED.mul(fleck), weed), ICE, frozen.mul(0.85));
  material.roughnessNode = mix(mix(float(0.24), float(0.9), weed), float(0.45), frozen);
  material.normalNode = transformDirection(normal, cameraViewMatrix);
  material.emissiveNode = sky.mul(weed.mul(0.9).oneMinus()).mul(frozen.mul(0.7).oneMinus());
}
