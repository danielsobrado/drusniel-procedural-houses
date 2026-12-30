import { DoubleSide, MeshLambertNodeMaterial } from 'three/webgpu';
import { attribute, float, mix, normalWorld, smoothstep, vec3 } from 'three/tsl';

// Linear albedo is square-root encoded. Alpha holds either a paint family or a lamp gain.
export function settlementMaterial(weather) {
  const material = new MeshLambertNodeMaterial({ flatShading: true, side: DoubleSide });
  const paint = attribute('proxyPaint', 'vec4');
  const base = paint.rgb.mul(paint.rgb);
  const code = paint.a.mul(255).round();
  const family = ['roof', 'timber', 'plaster', 'stone'];
  let colour = base;
  const shade = base.dot(vec3(0.3, 0.55, 0.15)).sqrt().mul(1.7).clamp(0.4, 1.3);
  family.forEach((name, index) => {
    colour = code.equal(float(index + 1)).select(mix(base, weather.paints[name].mul(shade), weather.paint), colour);
  });
  const snow = smoothstep(0.2, 0.82, normalWorld.y).mul(weather.snow);
  material.colorNode = mix(colour.mul(weather.wet.mul(0.22).oneMinus()), vec3(0.84, 0.88, 0.94), snow);
  material.emissiveNode = vec3(1, 0.48, 0.16).mul(weather.dusk).mul(code.sub(8).max(0).div(247));
  return material;
}
