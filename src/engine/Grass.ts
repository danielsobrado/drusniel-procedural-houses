import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, distance, fract, mix, positionGeometry, sin, smoothstep, step, transformNormalToView, uniform, vec3 } from 'three/tsl';
import { FLAT_LAND, type Land } from '../app/land';
import { seededRandom } from '../app/villageLayout';
import type { Palette } from '../config/labConfig';
import { Flowers } from './Flowers';
import { GRASS_BLEND, GRASS_REACHES, GrassCells, TUFT } from './grassCells';

const MOST = 26000;
const OWN_GREENS = ['#496d36', '#a5af54'] as const;

interface TuftKind {
  readonly blades: number;
  /** Half a blade's width at its root, in metres before scaling: fewer blades are wider, and cover as much. */
  readonly half: number;
  /** Whether a blade bends at a knee. A straight one is a single triangle. */
  readonly bent: boolean;
}

/** From the nearest to the farthest. */
const KINDS: readonly TuftKind[] = [
  { blades: 7, half: 0.011, bent: true },
  { blades: 3, half: 0.024, bent: true },
  { blades: 2, half: 0.044, bent: false }
];

/** One tuft: a few blades, bent ones of two triangles and a tip. */
function tuftGeometry({ blades, half, bent }: TuftKind): THREE.InstancedBufferGeometry {
  const random = seededRandom(5);
  const positions: number[] = [];
  for (let blade = 0; blade < blades; blade += 1) {
    const turn = (blade / blades) * Math.PI * 2 + random();
    const [cx, cz] = [Math.cos(turn), Math.sin(turn)];
    const root = 0.02 + random() * 0.1;
    const lean = 0.05 + random() * 0.12;
    const tall = 0.6 + random() * 0.4;
    const at = (side: number, height: number, bend: number): [number, number, number] =>
      [cx * (root + bend) - cz * side, height, cz * (root + bend) + cx * side];
    const corners = [at(-half, 0, 0), at(half, 0, 0), at(-half * 0.7, tall * 0.55, lean * 0.4), at(half * 0.7, tall * 0.55, lean * 0.4), at(0, tall, lean * 1.5)];
    for (const index of bent ? [0, 1, 2, 2, 1, 3, 2, 3, 4] : [0, 1, 4]) positions.push(...(corners[index] as [number, number, number]));
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // Never read, but every lit material asks for one.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  geometry.instanceCount = 0;
  return geometry;
}

/** Tufts round the scene, everywhere `clear` does not keep them out. */
export class Grass {
  public readonly object = new THREE.Group();

  private readonly first = uniform(new THREE.Color());
  private readonly second = uniform(new THREE.Color());
  private readonly flowers = new Flowers();
  private blooming: Palette['flowers'] | undefined;
  private readonly snow = uniform(0);
  private readonly cells = new GrassCells();
  private readonly kinds: readonly { readonly mesh: THREE.Mesh; readonly geometry: THREE.InstancedBufferGeometry; readonly tufts: THREE.InstancedBufferAttribute }[];
  private amount = 0;

  public constructor() {
    this.object.name = 'grass';
    this.object.add(this.flowers.object);
    this.kinds = KINDS.map((kind, index) => {
      const geometry = tuftGeometry(kind);
      const tufts = new THREE.InstancedBufferAttribute(new Float32Array(MOST * TUFT), TUFT);
      // Not marked as dynamic: three.js sends such a buffer whole in every frame, changed or not.
      geometry.setAttribute('tuft', tufts);
      const mesh = new THREE.Mesh(geometry, this.material(index));
      mesh.name = `grass-${index}`;
      mesh.receiveShadow = true;
      // Whole squares are left out before drawing.
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.object.add(mesh);
      return { mesh, geometry, tufts };
    });
  }

  private material(kind: number): THREE.MeshStandardNodeMaterial {
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92 });
    const tuft = attribute<'vec4'>('tuft', 'vec4');
    const foot = vec3(tuft.x, tuft.z, tuft.y);
    const tone = fract(sin(tuft.x.mul(12.9898).add(tuft.y.mul(78.233))).mul(43758.5));
    // Every tuft changes its kind at a distance of its own, so that no line runs over the meadow.
    const away = distance(cameraPosition, foot).add(tone.sub(0.5).mul(GRASS_BLEND * 2));
    const from = GRASS_REACHES[kind - 1];
    const last = kind === GRASS_REACHES.length - 1;
    const reach = GRASS_REACHES[kind] as number;
    const begins = from === undefined ? 1 : step(from, away);
    const ends = last ? smoothstep(reach, reach * 0.6, away) : step(away, reach);
    const size = tuft.w.mul(ends).mul(begins);
    const [c, s] = [cos(tone.mul(628)), sin(tone.mul(628))];
    const wide = positionGeometry.xz.mul(1.85);
    material.positionNode = vec3(wide.x.mul(c).add(wide.y.mul(s)), positionGeometry.y, wide.y.mul(c).sub(wide.x.mul(s))).mul(size).add(foot);
    const height = positionGeometry.y;
    const green = mix(this.first, this.second, tone).mul(height.mul(0.94).add(0.44));
    material.colorNode = mix(green, vec3(0.82, 0.86, 0.92), smoothstep(0.35, 0.95, height.mul(0.6).add(this.snow.mul(0.75))).mul(smoothstep(0, 0.12, this.snow)));
    // Every blade is lit like the ground, whichever side faces the camera.
    material.normalNode = transformNormalToView(vec3(0, 1, 0)).normalize();
    return material;
  }

  public setLook(amount: number, snow: number, palette: Palette | null = null): void {
    this.first.value.set(palette?.grass[0] ?? OWN_GREENS[0]);
    this.second.value.set(palette?.grass[1] ?? OWN_GREENS[1]);
    this.blooming = palette?.flowers;
    this.snow.value = snow;
    // Deep snow lies over the short blades.
    this.amount = Math.max(0, amount * (1 - Math.max(0, snow - 0.35) * 1.1));
    // Nothing blooms in the snow.
    this.flowers.setLook(snow > 0.05 ? 0 : this.amount, this.blooming);
  }

  /** Call it before drawing: it leaves out what the camera does not see. */
  public update(camera: THREE.Camera): void {
    const counts = this.cells.collect(camera, this.amount, this.kinds.map(({ tufts }) => tufts.array as Float32Array));
    counts?.forEach((count, index) => {
      const { mesh, geometry, tufts } = this.kinds[index] as (typeof this.kinds)[number];
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      tufts.clearUpdateRanges();
      tufts.addUpdateRange(0, count * TUFT);
      tufts.needsUpdate = true;
    });
  }

  /** Fills a circle. `rim` are places that get a taller tuft first, whatever `clear` says. */
  public plant(radius: number, share: number, clear: (x: number, z: number) => boolean, rim: readonly (readonly [number, number])[] = [], land: Land = FLAT_LAND): void {
    const random = seededRandom(21);
    const wanted = Math.round(MOST * share);
    const tufts = new Float32Array(wanted * TUFT);
    let count = 0;
    const set = (x: number, z: number, size: number): void => {
      tufts.set([x, z, land.at(x, z), size], count * TUFT);
      count += 1;
    };
    // Thinning takes tufts from the end, so the two kinds are mixed.
    const every = rim.length > 0 ? Math.max(1, Math.floor(wanted / rim.length)) : Infinity;
    let next = 0;
    for (let tries = 0; tries < wanted * 1.6 && count < wanted; tries += 1) {
      const angle = random() * Math.PI * 2;
      const distance = radius * Math.sqrt(random());
      const x = Math.sin(angle) * distance;
      const z = Math.cos(angle) * distance;
      if (clear(x, z)) continue;
      const patch = Math.sin(0.94 * x + 0.45 * z) * Math.cos(0.89 * z - 0.14 * x);
      const size = (0.21 + random() * 0.27) * (1 + 0.42 * patch) * (1 - 0.5 * (distance / radius) ** 4);
      set(x, z, size);
      const place = count % every === 0 && count < wanted ? rim[next] : undefined;
      if (!place) continue;
      next += 1;
      set(place[0], place[1], 0.2 + random() ** 2 * 0.42);
    }
    this.cells.fill(tufts, count);
    this.flowers.plant(tufts, count);
    this.flowers.setLook(this.snow.value > 0.05 ? 0 : this.amount, this.blooming);
  }

  public dispose(): void {
    this.flowers.dispose();
    for (const { mesh, geometry } of this.kinds) {
      geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
