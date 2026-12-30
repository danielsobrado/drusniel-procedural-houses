import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, float, mix, normalGeometry, positionGeometry, sin, smoothstep, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import { seededRandom } from '../app/villageLayout';
import { LAB, type Palette } from '../config/labConfig';

const TREES = 230;
/** Metres from the middle, before the meadow grows with what stands in it: the trees keep between these. */
const NEAREST = 28, FARTHEST = 60;
/** One tree in so many blossoms. */
const BLOSSOMS = 4.5;
const plain = LAB.woodland.layers[1] as (typeof LAB.woodland.layers)[number];

/** One round tree in loose leaves: boughs of leaf blades over a dark core, on a trunk. A leaf is lit like the bough it lies on. */
function treeGeometry(): THREE.InstancedBufferGeometry {
  const random = seededRandom(31);
  const points: number[] = [], normals: number[] = [], lights: number[] = [];
  const [a, b, c, out, side, up] = Array.from({ length: 6 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const push = (corners: readonly THREE.Vector3[], normal: THREE.Vector3, light: number, middle?: THREE.Vector3): void => {
    for (const corner of corners) {
      points.push(corner.x, corner.y, corner.z);
      // Round a middle the light runs smoothly over the corners.
      const n = middle ? corner.clone().sub(middle).normalize() : normal;
      normals.push(n.x, n.y, n.z);
      lights.push(light);
    }
  };
  // Boughs: x, y, z and radius, in metres of a tree about eight metres tall.
  const boughs = [[0, 5, 0, 2.6], [2, 3.1, 0.6, 2], [-1.9, 3.4, 0.8, 2.1], [0.4, 2.9, -2, 2], [-0.5, 2.4, 2, 1.8], [0.6, 6.7, 0.2, 1.7]] as const;
  for (const [x, y, z, radius] of boughs) {
    const core = new THREE.IcosahedronGeometry(radius * 0.86, 1).getAttribute('position');
    for (let i = 0; i < core.count; i += 3) {
      for (const [corner, at] of [[a, i], [b, i + 1], [c, i + 2]] as const) corner.fromBufferAttribute(core, at).add(out.set(x, y, z));
      side.copy(a).add(b).add(c).divideScalar(3).sub(out).normalize();
      push([a, b, c], side, 0.1 + 0.3 * Math.max(0, side.y), out);
    }
    for (let leaf = 0; leaf < 210; leaf += 1) {
      const turn = random() * Math.PI * 2, rise = random() * 1.75 - 0.75, flat = Math.sqrt(Math.max(0, 1 - rise * rise));
      out.set(Math.cos(turn) * flat, rise, Math.sin(turn) * flat).normalize();
      side.set(-out.z, (random() - 0.5) * 0.9, out.x).normalize();
      up.crossVectors(out, side).normalize();
      const long = 0.34 + random() * 0.3, wide = long * 0.36;
      const root = new THREE.Vector3(x, y, z).addScaledVector(out, radius * (0.84 + random() * 0.14));
      a.copy(root).addScaledVector(side, -wide);
      b.copy(root).addScaledVector(side, wide);
      c.copy(root).addScaledVector(up, long * (random() < 0.5 ? 1 : -1)).addScaledVector(out, long * 0.6);
      // The top of the crown takes the light and its foot keeps the shade.
      push([a, b, c], out, Math.min(1, Math.max(0, 0.18 + 0.42 * out.y + (root.y - 3) * 0.11 + random() * 0.2)));
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const [p, q] = [i, i + 1].map((step) => step * Math.PI / 3) as [number, number];
    out.set(Math.cos((p + q) / 2), 0, Math.sin((p + q) / 2));
    a.set(Math.cos(p) * 0.3, -0.5, Math.sin(p) * 0.3);
    b.set(Math.cos(q) * 0.3, -0.5, Math.sin(q) * 0.3);
    c.set(0, 5, 0);
    push([a, b, c], out, -1);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('light', new THREE.Float32BufferAttribute(lights, 1));
  return geometry;
}

/** x, z, size and a number of its own for every tree. They stand in groves with gaps to look through. */
export function groveTrees(): Float32Array {
  const random = seededRandom(77);
  const trees = new Float32Array(TREES * 4);
  for (let count = 0; count < TREES;) {
    const angle = random() * Math.PI * 2, deep = random();
    if (Math.sin(angle * 5 + 0.6) + 0.6 * Math.sin(angle * 11) < random() * 1.1 - 0.75 - deep * 0.5) continue;
    const radius = NEAREST + (FARTHEST - NEAREST) * deep;
    trees.set([Math.cos(angle) * radius, Math.sin(angle) * radius, 0.62 + random() * 0.6, random()], count * 4);
    count += 1;
  }
  return trees;
}

/** The trees round a meadow, in the colours of its palette: one draw call. */
export class Groves {
  private readonly shade = uniform(new THREE.Color(plain.shade));
  private readonly sun = uniform(new THREE.Color(plain.sun));
  private readonly bloom = uniform(new THREE.Color(plain.sun));
  private readonly snow = uniform(0);
  private readonly spread = uniform(1);
  private readonly material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  public readonly mesh: THREE.Mesh;

  public constructor() {
    const geometry = treeGeometry();
    geometry.setAttribute('tree', new THREE.InstancedBufferAttribute(groveTrees(), 4));
    geometry.instanceCount = TREES;
    const tree = attribute<'vec4'>('tree', 'vec4'), light = attribute<'float'>('light', 'float');
    const foot = tree.xy.mul(this.spread);
    // Whoever looks from beyond the trees looks through the ones on their own side.
    const eye = vec2(cameraPosition.x, cameraPosition.z), away = eye.length();
    const before = smoothstep(0.1, 0.5, eye.div(away.max(0.01)).dot(tree.xy.normalize())).mul(smoothstep(NEAREST - 9, NEAREST - 3, away.div(this.spread)));
    const size = tree.z.mul(float(1).sub(before));
    const [c, s] = [cos(tree.w.mul(628)), sin(tree.w.mul(628))];
    const turned = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    this.material.positionNode = turned(positionGeometry).mul(size).add(vec3(foot.x, 0, foot.y));
    this.material.normalNode = transformNormalToView(turned(normalGeometry)).normalize();
    // Some trees are greener and some more golden, and one here and there blossoms.
    const green = mix(this.sun, mix(this.shade, this.sun, 0.25), smoothstep(0.3, 0.8, tree.w));
    const blossom = smoothstep(1 / BLOSSOMS, 1 / BLOSSOMS - 0.001, tree.w);
    const high = mix(green, this.bloom, blossom), low = mix(this.shade.mul(0.62), this.bloom.mul(0.62), blossom);
    const leaf = mix(low, high, light.max(0));
    const white = smoothstep(0.35, 0.8, light.add(normalGeometry.y.mul(0.35))).mul(this.snow);
    this.material.colorNode = mix(mix(vec3(0.09, 0.06, 0.045), leaf, smoothstep(-0.5, -0.1, light)), vec3(0.77, 0.84, 0.91), white);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'groves';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  public setLook(enabled: boolean, snow: number, spread: number, palette: Palette | null): void {
    this.mesh.visible = enabled;
    this.snow.value = snow;
    this.spread.value = spread;
    this.shade.value.set(palette?.woods[0] ?? plain.shade);
    this.sun.value.set(palette?.woods[1] ?? plain.sun);
    // It blossoms in a light tint of the flowers at its foot.
    this.bloom.value.set(palette?.flowers.colors[0] ?? plain.sun).lerp(new THREE.Color('#ffffff'), palette ? 0.3 : 0);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
