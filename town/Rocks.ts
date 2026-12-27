import * as THREE from 'three/webgpu';
import { abs, attribute, normalWorldGeometry, positionWorld, select } from 'three/tsl';
import { generateStone } from '@drusniel/procedural-stone';
import { bakedInputs, dressSurface, type DressedSurface } from 'procedural-texture-lab/layers';
import { distanceToLine, seededRandom } from '../src/app/villageLayout';
import type { TownOrder, TownWeather } from '../src/engine/TownCompany';
import { wildPlaces, type Place } from './routes';
import type { Surfaces } from './Surfaces';

const MOST = 90;
/** Metres across: many small ones, a few that one walks round. */
const SMALLEST = 0.35, LARGEST = 3.2;

const breath = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Rocks of the land: shapes from the stone library, their faces, moss and snow from the texture library. */
export class Rocks {
  public readonly object = new THREE.Group();

  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private readonly dressed = new Map<string, { readonly material: THREE.MeshStandardNodeMaterial; readonly surface: DressedSurface }>();
  private weather: TownWeather | null = null;

  public constructor(private readonly surfaces: Surfaces) {}

  public async settle({ look: { rocks }, plan, seed, greenery, away, land }: TownOrder, signal: AbortSignal): Promise<void> {
    if (greenery <= 0) {
      this.clear();
      return;
    }
    const { material } = await this.dress(rocks.surface, rocks.moss);
    const shapes: THREE.BufferGeometry[] = [];
    for (const archetype of rocks.shapes) {
      for (const variant of [0, 1]) {
        if (signal.aborted) return;
        shapes.push(this.shape(archetype, variant));
        // A shape takes a tenth of a second.
        await breath();
      }
    }
    if (signal.aborted) return;
    this.clear();
    const random = seededRandom(seed * 23 + 9);
    const toStreet = (x: number, z: number): number => Math.min(...plan.streets.map(({ points }) => distanceToLine(points, x, z)));
    const places = wildPlaces(plan, Math.round(MOST * greenery), seed * 11 + 2, 2.2, 30, away, toStreet);
    shapes.forEach((geometry, index) => {
      const own = places.filter((_, place) => place % shapes.length === index);
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, own.length));
      mesh.count = own.length;
      own.forEach(([x, z]: Place, one) => {
        const size = SMALLEST + random() ** 3.2 * (LARGEST - SMALLEST);
        mesh.setMatrixAt(one, new THREE.Matrix4().compose(
          new THREE.Vector3(x, land.at(x, z) + size * 0.16, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler((random() - 0.5) * 0.3, random() * Math.PI * 2, (random() - 0.5) * 0.3)),
          new THREE.Vector3(size, size * (0.75 + random() * 0.4), size)
        ));
      });
      mesh.name = 'rocks';
      mesh.castShadow = mesh.receiveShadow = true;
      this.object.add(mesh);
    });
  }

  public setWeather(weather: TownWeather): void {
    this.weather = weather;
    for (const { surface: { uniforms } } of this.dressed.values()) {
      if (uniforms.snow?.amount) uniforms.snow.amount.value = weather.snow;
      if (uniforms.wet?.amount) uniforms.wet.amount.value = weather.wet;
    }
  }

  public clear(): void {
    for (const mesh of [...this.object.children] as THREE.InstancedMesh[]) {
      mesh.removeFromParent();
      mesh.dispose();
    }
  }

  private async dress(id: string, moss: number): Promise<{ readonly material: THREE.MeshStandardNodeMaterial }> {
    const key = `${id} ${moss}`;
    const known = this.dressed.get(key);
    if (known) return known;
    const [baked, textures] = await Promise.all([this.surfaces.bake(id, 512), this.surfaces.layers]);
    // Laid on from the side a face looks to, in metres of the world.
    const facing = abs(normalWorldGeometry);
    const at = select(facing.y.greaterThan(facing.x.max(facing.z)), positionWorld.xz, select(facing.x.greaterThan(facing.z), positionWorld.zy, positionWorld.xy));
    const inputs = bakedInputs(baked, at.div(baked.tileMetres));
    const surface = dressSurface({ ...inputs, color: inputs.color.mul(attribute<'float'>('tone', 'float')) }, {
      textures, position: positionWorld, normal: normalWorldGeometry, height: positionWorld.y,
      layers: [{ layer: 'moss', amount: moss }, { layer: 'wet', amount: 0 }, { layer: 'snow', amount: 0 }]
    });
    const made = { surface, material: surface.applyTo(new THREE.MeshStandardNodeMaterial()) };
    this.dressed.set(key, made);
    if (this.weather) this.setWeather(this.weather);
    return made;
  }

  private shape(archetype: string, variant: number): THREE.BufferGeometry {
    const key = `${archetype} ${variant}`;
    const known = this.shapes.get(key);
    if (known) return known;
    const { mesh } = generateStone({ archetype: archetype as Parameters<typeof generateStone>[0]['archetype'], seed: 41 + variant * 97, quality: false });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
    // Worn faces are lighter, and hollows lie in their own shade.
    geometry.setAttribute('tone', new THREE.Float32BufferAttribute(Array.from(mesh.tones, (tone, i) => (0.62 + tone * 0.5) * (1 - (mesh.cavities[i] ?? 0) * 1.2)), 1));
    geometry.setIndex(Array.from(mesh.indices));
    this.shapes.set(key, geometry);
    return geometry;
  }
}
