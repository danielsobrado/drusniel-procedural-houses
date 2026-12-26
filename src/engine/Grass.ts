import * as THREE from 'three/webgpu';
import { attribute, mix, positionGeometry, smoothstep, transformNormalToView, uniform, vec3 } from 'three/tsl';
import { seededRandom } from '../app/villageLayout';

const MOST = 26000;
const BLADES = 7;

/** One tuft: a few bent blades, two triangles and a tip each. */
function tuftGeometry(): THREE.BufferGeometry {
  const random = seededRandom(5);
  const positions: number[] = [];
  const normals: number[] = [];
  for (let blade = 0; blade < BLADES; blade += 1) {
    const turn = (blade / BLADES) * Math.PI * 2 + random();
    const [cx, cz] = [Math.cos(turn), Math.sin(turn)];
    const root = 0.02 + random() * 0.1;
    const lean = 0.05 + random() * 0.12;
    const tall = 0.6 + random() * 0.4;
    const half = 0.011;
    const at = (side: number, height: number, bend: number): [number, number, number] =>
      [cx * (root + bend) - cz * side, height, cz * (root + bend) + cx * side];
    const corners = [at(-half, 0, 0), at(half, 0, 0), at(-half * 0.7, tall * 0.55, lean * 0.4), at(half * 0.7, tall * 0.55, lean * 0.4), at(0, tall, lean * 1.5)];
    for (const index of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
      positions.push(...(corners[index] as [number, number, number]));
      // Lit like the ground it grows from, so that a meadow does not sparkle.
      normals.push(cx * 0.25, 1, cz * 0.25);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/** Tufts round the scene, everywhere `clear` does not keep them out. */
export class Grass {
  public readonly mesh: THREE.InstancedMesh;

  private readonly first = uniform(new THREE.Color('#5a6d34'));
  private readonly second = uniform(new THREE.Color('#8a8a52'));
  private readonly snow = uniform(0);
  private count = 0;
  private amount = 0;

  public constructor() {
    const geometry = tuftGeometry();
    const tones = Float32Array.from({ length: MOST }, ((random) => () => random())(seededRandom(8)));
    geometry.setAttribute('tone', new THREE.InstancedBufferAttribute(tones, 1));
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92 });
    const height = positionGeometry.y;
    const green = mix(this.first, this.second, attribute<'float'>('tone', 'float')).mul(height.mul(0.75).add(0.42));
    material.colorNode = mix(green, vec3(0.82, 0.86, 0.92), smoothstep(0.35, 0.95, height.mul(0.6).add(this.snow.mul(0.75))).mul(smoothstep(0, 0.12, this.snow)));
    // Every blade is lit like the ground, whichever side faces the camera.
    material.normalNode = transformNormalToView(vec3(0, 1, 0)).normalize();
    this.mesh = new THREE.InstancedMesh(geometry, material, MOST);
    this.mesh.name = 'grass';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  public setLook(amount: number, snow: number): void {
    this.snow.value = snow;
    this.amount = amount;
    this.thin();
  }

  private thin(): void {
    const { amount } = this;
    const snow = this.snow.value;
    // Deep snow lies over the short blades.
    this.mesh.count = Math.round(this.count * amount * (1 - Math.max(0, snow - 0.35) * 1.1));
    this.mesh.visible = this.mesh.count > 0;
  }

  /** Fills a circle. `rim` are places that get a taller tuft first, whatever `clear` says. */
  public plant(radius: number, share: number, clear: (x: number, z: number) => boolean, rim: readonly (readonly [number, number])[] = []): void {
    const random = seededRandom(21);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const wanted = Math.round(MOST * share);
    this.count = 0;
    const set = (x: number, z: number, size: number): void => {
      matrix.compose(new THREE.Vector3(x, 0, z), turn.setFromAxisAngle(up, random() * 6.28), new THREE.Vector3(size * 1.5, size, size * 1.5));
      this.mesh.setMatrixAt(this.count, matrix);
      this.count += 1;
    };
    // Thinning takes tufts from the end, so the two kinds are mixed.
    const every = rim.length > 0 ? Math.max(1, Math.floor(wanted / rim.length)) : Infinity;
    let next = 0;
    for (let tries = 0; tries < wanted * 1.6 && this.count < wanted; tries += 1) {
      const angle = random() * Math.PI * 2;
      const distance = radius * Math.sqrt(random());
      const x = Math.sin(angle) * distance;
      const z = Math.cos(angle) * distance;
      if (clear(x, z)) continue;
      const size = (0.16 + random() * 0.24) * (1 - 0.5 * (distance / radius) ** 4);
      set(x, z, size);
      const place = this.count % every === 0 && this.count < wanted ? rim[next] : undefined;
      if (!place) continue;
      next += 1;
      set(place[0], place[1], 0.14 + random() ** 2 * 0.34);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.thin();
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
