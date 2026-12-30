import * as THREE from 'three/webgpu';
import { float, mix, normalLocal, positionGeometry, smoothstep, texture, uniform, vec3, vertexColor } from 'three/tsl';
import { seededRandom } from '../app/villageLayout';
import { houseNoiseTexture } from '../kernel/materials/houseNoise.js';
import { LAB, type Palette } from '../config/labConfig';

const woods = LAB.woodland;

/** Distant contours only. Each crest rises from a sloping skirt buried in the meadow. */
export function woodlandGeometry(): THREE.BufferGeometry {
  const random = seededRandom(woods.seed);
  const points: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const direction = new THREE.Vector3();
  const tint = new THREE.Color();
  for (const layer of woods.layers) {
    const { segments, radius, height, crowns, shade, sun } = layer;
    const first = points.length / 3;
    const low = new THREE.Color(shade), high = new THREE.Color(sun);
    const phase = random() * Math.PI * 2;
    for (let i = 0; i < segments; i++) {
      const angle = (i + random() * 0.45) * Math.PI * 2 / segments;
      const x = Math.cos(angle), z = Math.sin(angle);
      const wave = (freq: number) => Math.sin(angle * freq + phase);
      const hill = 0.6 + 0.23 * wave(5) + 0.14 * wave(9) + 0.08 * wave(17);
      const grove = 0.52 + 0.32 * wave(24) + 0.16 * wave(45);
      const tree = crowns * (0.25 + grove) * (0.36 + random() * 0.64);
      const top = height * hill + tree;
      const reach = radius + 4 * wave(4) + 1.8 * wave(11);
      const light = 0.7 + 0.2 * wave(19) + 0.1 * random();
      const add = (r: number, y: number, value: number, slope: number): void => {
        points.push(x * r, y, z * r);
        direction.set(-x, slope, -z).normalize();
        normals.push(direction.x, direction.y, direction.z);
        tint.lerpColors(low, high, value);
        colors.push(tint.r, tint.g, tint.b);
      };
      add(reach - layer.depth, -0.4, 0.32, 3);
      add(reach - layer.depth * 0.2, height * hill * 0.72, light * 0.3, 0.85);
      add(reach - tree * 0.4, top, light, 1.5);
      const a = first + i * 3, b = first + ((i + 1) % segments) * 3;
      for (let j = 0; j < 2; j++) indices.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

export class Woodland {
  private readonly snow = uniform(0);
  private readonly shade = uniform(new THREE.Color());
  private readonly sun = uniform(new THREE.Color());
  private readonly dyed = uniform(0);
  private readonly material = new THREE.MeshLambertNodeMaterial();
  public readonly mesh = new THREE.Mesh(woodlandGeometry(), this.material);

  public constructor() {
    this.mesh.name = 'woodland';
    this.mesh.visible = false;
    const patch = texture(houseNoiseTexture(), positionGeometry.xz.mul(0.035)).g;
    // One grove catches the light while the next stands dark.
    const grove = texture(houseNoiseTexture(), positionGeometry.xz.mul(0.0061)).g;
    const lit = smoothstep(0.06, 0.2, vertexColor().g).mul(smoothstep(0.42, 0.6, grove).mul(0.85).add(0.15));
    const own = mix(vertexColor().rgb, mix(this.shade, this.sun, lit), float(this.dyed));
    const green = own.mul(patch.mul(0.52).add(0.74));
    const lying = smoothstep(0.65, 0.98, normalLocal.y.add(patch.sub(0.5).mul(0.22)));
    this.material.colorNode = mix(green, vec3(0.77, 0.84, 0.91), lying.mul(this.snow));
  }

  public setLook(enabled: boolean, snow: number, reach: number, palette: Palette | null = null): void {
    this.dyed.value = palette ? 1 : 0;
    if (palette) {
      this.shade.value.set(palette.woods[0]);
      this.sun.value.set(palette.woods[1]);
    }
    this.snow.value = snow;
    this.mesh.visible = enabled;
    this.mesh.scale.setScalar(Math.max(1, reach / woods.referenceReach));
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
