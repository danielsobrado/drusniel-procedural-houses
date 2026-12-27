import type * as THREE from 'three/webgpu';
import { Group } from 'three/webgpu';
import { isTreeId, PLACEMENT_STRIDE, VegetationBuilder } from '@drusniel/procedural-valleys';
import { VegetationKit, ViewScope, type VegetationLayer } from '@drusniel/procedural-valleys/three';
import { distanceToLine, seededRandom } from '../src/app/villageLayout';
import type { TownOrder, TownWeather } from '../src/engine/TownCompany';
import { wildPlaces, type Place } from './routes';

const MOST_TREES = 90;
const MOST_PLANTS = 110;
/** Shapes grown of each kind of tree. */
const SHAPES = 2;
const LEVELS = [1, 2, 3];

/** Trees and low plants of the land, round the village and here and there between its houses. */
export class Greenery {
  public readonly object = new Group();

  private readonly kit = new VegetationKit(undefined, 256);
  private readonly view = new ViewScope();
  private readonly builder = new VegetationBuilder([0, 1].map(() => new Worker(new URL('./tree.worker.ts', import.meta.url), { type: 'module' })));
  private layers: VegetationLayer[] = [];

  public constructor(renderer: THREE.WebGPURenderer) {
    this.kit.useBillboards(renderer);
    this.kit.environment.setWind({ bearing: 20, strength: 0.45, gusts: 0.5 });
    this.view.crownShadows = true;
  }

  public async settle({ look, plan, seed, greenery, away, land }: TownOrder, signal: AbortSignal): Promise<void> {
    const toStreet = (x: number, z: number): number => Math.min(...plan.streets.map(({ points }) => distanceToLine(points, x, z)));
    const random = seededRandom(seed * 17 + 1);
    const recipes = (species: string) => Array.from({ length: SHAPES }, (_, shape) => ({ species, seed: seed + shape * 31, age: shape ? 0.8 : 1 }));
    const grow = (ids: readonly string[]) => Promise.all(greenery > 0 ? ids.flatMap(recipes).map((recipe, index) => ({ ...recipe, seed: recipe.seed + index })).map((recipe) => this.builder.build('tree', { recipe, levels: LEVELS })) : []);
    // Shrubs are small trees to the library, and stand among the low plants here.
    const [grown, shrubs, plants] = await Promise.all([
      grow(look.trees), grow(look.plants.filter(isTreeId)),
      Promise.all(greenery > 0 ? look.plants.filter((id) => !isTreeId(id)).map(async (id) => ({ id, meshes: await this.builder.build('plant', { id, levels: LEVELS }) })) : [])
    ]);
    if (signal.aborted) return;
    this.clear();
    const share = (places: readonly Place[], of: number, one: number, sizes: readonly [number, number]): Float32Array =>
      new Float32Array(places.filter((_, index) => index % of === one).flatMap(([x, z]) =>
        [x, land.at(x, z) - 0.03, z, random() * Math.PI * 2, sizes[0] + random() * (sizes[1] - sizes[0]), random(), random(), (random() - 0.5) * 0.06, (random() - 0.5) * 0.06]));
    if (PLACEMENT_STRIDE !== 9) throw new Error('The valley library places plants in another way than this expects.');
    const woods = wildPlaces(plan, Math.round(MOST_TREES * greenery * (look.woods ?? 1)), seed * 3 + 11, 5, 42, away, toStreet);
    const low = wildPlaces(plan, Math.round(MOST_PLANTS * greenery), seed * 5 + 7, 1.6, 26, away, toStreet);
    const kinds = shrubs.length + plants.length;
    this.layers = [
      ...grown.map((tree, index) => this.kit.treeLayer(tree, LEVELS, share(woods, grown.length, index, [0.7, 1.05]))),
      ...shrubs.map((tree, index) => this.kit.treeLayer(tree, LEVELS, share(low, kinds, index, [0.6, 1.1]))),
      ...plants.map(({ id, meshes }, index) => this.kit.plantLayer(id, meshes, LEVELS, share(low, kinds, shrubs.length + index, [0.8, 1.3])))
    ];
    for (const { object } of this.layers) this.object.add(object);
  }

  public setWeather({ snow, wet, sun }: TownWeather): void {
    const { environment } = this.kit;
    // Trees that shed their leaves have done so where snow lies.
    environment.setSeason({ snow, bare: snow > 0.15 ? 1 : 0, autumn: snow > 0.15 ? 1 : 0, spring: 0, dry: snow * 0.5 });
    environment.setLeafLight({ wet });
    environment.sunDirection.value.copy(sun);
  }

  public update(seconds: number, camera: THREE.PerspectiveCamera): void {
    if (this.layers.length === 0) return;
    this.kit.environment.update(seconds);
    this.kit.refreshBillboards(1);
    this.view.read(camera);
    for (const layer of this.layers) layer.update(this.view);
  }

  public clear(): void {
    for (const layer of this.layers.splice(0)) {
      layer.object.removeFromParent();
      layer.dispose();
    }
  }
}
