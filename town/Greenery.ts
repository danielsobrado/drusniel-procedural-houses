import type * as THREE from 'three/webgpu';
import { Group } from 'three/webgpu';
import { isTreeId, PLACEMENT_STRIDE, VegetationBuilder } from '@drusniel/procedural-valleys';
import { VegetationKit, ViewScope, type VegetationLayer } from '@drusniel/procedural-valleys/three';
import { distanceToLine, seededRandom } from '../src/app/villageLayout';
import type { TownOrder, TownWeather } from '../src/engine/TownCompany';
import { Bushes } from './Bushes';
import { grovePlaces, wildPlaces, type Place } from './routes';

const MOST_TREES = 280;
const MOST_PLANTS = 125;
/** Shapes grown of each kind of tree. */
const SHAPES = 2;
const LEVELS = [1, 2, 3];

/** Trees, lush bushes and low plants of the land, round the village and hugging its houses. */
export class Greenery {
  public readonly object = new Group();

  private readonly kit = new VegetationKit(undefined, 256);
  private readonly view = new ViewScope();
  private readonly builder = new VegetationBuilder([0, 1].map(() => new Worker(new URL('./tree.worker.ts', import.meta.url), { type: 'module' })));
  private readonly bushes = new Bushes();
  private layers: VegetationLayer[] = [];

  public constructor(renderer: THREE.WebGPURenderer) {
    this.kit.useBillboards(renderer);
    this.kit.environment.setFeatures({
      crownTone: true,
      colourPatches: true,
      groundTint: true,
      softTurn: true,
      leafThickness: true,
      rimGlow: true,
      skyFill: true,
      crownNormals: true,
      leafShadows: true,
      sunFlecks: true,
      shadowEdge: true,
      crownEdges: true,
      airLight: true,
      footSlope: true,
      footShade: true,
      footSoil: true,
      barkGrade: true
    });
    this.kit.environment.setLeafLight({ transmission: 1.0, wrap: 0.44, occlusion: 0.9 });
    this.kit.environment.groundTone.value.set('#4d5433');
    this.kit.environment.skyHorizon.value.set('#e6c79a');
    this.kit.environment.haze.value = 0.46;
    this.kit.environment.setWind({ bearing: 20, strength: 0.45, gusts: 0.5 });
    this.view.crownShadows = true;
    this.object.add(this.bushes.object);
  }

  public async settle(order: TownOrder, signal: AbortSignal): Promise<void> {
    const { look, palette, plan, seed, greenery, away, land } = order;
    if (palette) {
      this.kit.environment.groundTone.value.set(palette.grass[0]);
      this.kit.environment.skyHorizon.value.set(palette.air);
    }
    this.kit.environment.setShadowArea({ x: 0, y: 0, z: 0 }, plan.radius + 8);
    this.bushes.setPalette(palette ?? null);
    const toStreet = (x: number, z: number): number => Math.min(...plan.streets.map(({ points }) => distanceToLine(points, x, z)));
    const random = seededRandom(seed * 17 + 1);
    const recipes = (species: string, count = SHAPES) =>
      Array.from({ length: count }, (_, shape) => ({ species, seed: seed + shape * 31, age: shape ? 0.85 : 1 }));
    const grow = (specs: readonly { readonly species: string; readonly count?: number }[]) =>
      Promise.all(
        greenery > 0
          ? specs
              .flatMap(({ species, count }) => recipes(species, count))
              .map((recipe, index) => ({ ...recipe, seed: recipe.seed + index }))
              .map((recipe) => this.builder.build('tree', { recipe, levels: LEVELS }))
          : []
      );
    // Favor dense-crowned broadleaf oaks mixed with deep cool-emerald shade/evergreen canopies (beech & spruce)
    // for rich warm-vs-cool tonal layering in the background grove, keeping stark birch & cherry subtle and far out.
    const primaryTrees = look.trees.filter((id) => id !== 'cherry' && id !== 'birch');
    const accentBirch = primaryTrees.length > 0 && look.trees.includes('birch');
    const accentCherry = (primaryTrees.length > 0 || accentBirch) && look.trees.includes('cherry');
    const baseTrees = primaryTrees.length > 0 ? primaryTrees : look.trees.filter((id) => id !== 'cherry');
    const isLushBroadleaf =
      !baseTrees.includes('dead') && baseTrees.some((id) => id === 'oak' || id === 'beech' || id === 'maple' || id === 'ancient_oak');
    const shadeCompanions: string[] = [];
    if (isLushBroadleaf) {
      if (!baseTrees.includes('beech')) shadeCompanions.push('beech');
      if (!baseTrees.includes('spruce') && !baseTrees.includes('pine') && !baseTrees.includes('fir')) shadeCompanions.push('spruce');
    }
    const primaryShapes = baseTrees.length === 1 ? 2 : SHAPES;
    const treeSpecs: { readonly species: string; readonly count: number }[] = [
      ...baseTrees.map((species) => ({ species, count: primaryShapes })),
      ...shadeCompanions.map((species) => ({ species, count: 1 })),
      ...(accentBirch ? [{ species: 'birch', count: 1 }] : []),
      ...(accentCherry ? [{ species: 'cherry', count: 1 }] : [])
    ];
    const effectiveSpecs = treeSpecs.length > 0 ? treeSpecs : look.trees.map((species) => ({ species, count: SHAPES }));
    // Shrubs are small trees to the library, and stand among the low plants here.
    const [grown, shrubs, plants] = await Promise.all([
      grow(effectiveSpecs),
      grow(look.plants.filter(isTreeId).map((species) => ({ species, count: SHAPES }))),
      Promise.all(greenery > 0 ? look.plants.filter((id) => !isTreeId(id)).map(async (id) => ({ id, meshes: await this.builder.build('plant', { id, levels: LEVELS }) })) : [])
    ]);
    if (signal.aborted) return;
    this.clear();
    const pack = (places: readonly Place[], sizes: readonly [number, number]): Float32Array =>
      new Float32Array(
        places.flatMap(([x, z]) => [
          x,
          land.at(x, z) - 0.03,
          z,
          random() * Math.PI * 2,
          sizes[0] + random() * (sizes[1] - sizes[0]),
          random(),
          random(),
          (random() - 0.5) * 0.06,
          (random() - 0.5) * 0.06
        ])
      );
    const share = (places: readonly Place[], of: number, one: number, sizes: readonly [number, number]): Float32Array =>
      pack(places.filter((_, index) => index % of === one), sizes);
    if (PLACEMENT_STRIDE !== 9) throw new Error('The valley library places plants in another way than this expects.');
    const woods = grovePlaces(plan, Math.round(MOST_TREES * greenery * (look.woods ?? 1)), seed * 3 + 11, 2.75, 34, away, toStreet);
    const low = wildPlaces(plan, Math.round(MOST_PLANTS * greenery), seed * 5 + 7, 1.6, 26, away, toStreet);
    const kinds = shrubs.length + plants.length;
    const treeLayers: VegetationLayer[] = [];
    if ((accentBirch || accentCherry || shadeCompanions.length > 0) && grown.length > 1) {
      let cursor = grown.length;
      const cherryTree = accentCherry ? grown[--cursor] : undefined;
      const birchTree = accentBirch ? grown[--cursor] : undefined;
      const companionTrees = shadeCompanions.length > 0 ? grown.slice(cursor - shadeCompanions.length, cursor) : [];
      cursor -= shadeCompanions.length;
      const primaryGrown = grown.slice(0, Math.max(1, cursor));
      const primaryPlaces: Place[] = [];
      const companionPlaces: Place[] = [];
      const birchPlaces: Place[] = [];
      const cherryPlaces: Place[] = [];
      const pickRandom = seededRandom(seed * 29 + 7);
      for (const spot of woods) {
        const far = Math.hypot(spot[0], spot[1]);
        const roll = pickRandom();
        if (cherryTree && far > plan.radius + 7 && roll < 0.08) {
          cherryPlaces.push(spot);
        } else if (birchTree && far > plan.radius + 11 && roll < 0.1) {
          birchPlaces.push(spot);
        } else if (companionTrees.length > 0 && roll < 0.52) {
          companionPlaces.push(spot);
        } else {
          primaryPlaces.push(spot);
        }
      }
      treeLayers.push(...primaryGrown.map((tree, index) => this.kit.treeLayer(tree, LEVELS, share(primaryPlaces, primaryGrown.length, index, [1.45, 2.4]))));
      if (companionTrees.length > 0 && companionPlaces.length > 0) {
        treeLayers.push(
          ...companionTrees.map((tree, index) =>
            this.kit.treeLayer(tree, LEVELS, share(companionPlaces, companionTrees.length, index, [1.55, 2.55]))
          )
        );
      }
      if (birchTree && birchPlaces.length > 0) {
        treeLayers.push(this.kit.treeLayer(birchTree, LEVELS, pack(birchPlaces, [1.35, 2.05])));
      }
      if (cherryTree && cherryPlaces.length > 0) {
        treeLayers.push(this.kit.treeLayer(cherryTree, LEVELS, pack(cherryPlaces, [1.25, 1.85])));
      }
    } else {
      treeLayers.push(...grown.map((tree, index) => this.kit.treeLayer(tree, LEVELS, share(woods, grown.length, index, [1.45, 2.4]))));
    }
    this.layers = [
      ...treeLayers,
      ...shrubs.map((tree, index) => this.kit.treeLayer(tree, LEVELS, share(low, kinds, index, [0.7, 1.2]))),
      ...plants.map(({ id, meshes }, index) => this.kit.plantLayer(id, meshes, LEVELS, share(low, kinds, shrubs.length + index, [0.85, 1.35])))
    ];
    for (const { object } of this.layers) this.object.add(object);
    this.bushes.settle(order, woods, toStreet);
  }

  public setWeather(weather: TownWeather): void {
    const { snow, wet, sun } = weather;
    const { environment } = this.kit;
    // Trees that shed their leaves have done so where snow lies.
    environment.setSeason({ snow, bare: snow > 0.15 ? 1 : 0, autumn: snow > 0.15 ? 1 : 0, spring: 0, dry: snow * 0.5 });
    environment.setLeafLight({ wet });
    environment.sunDirection.value.copy(sun);
    this.bushes.setWeather(weather);
  }

  public update(seconds: number, camera: THREE.PerspectiveCamera): void {
    this.bushes.update(seconds);
    if (this.layers.length === 0) return;
    this.kit.environment.update(seconds);
    this.kit.refreshBillboards(1);
    this.view.read(camera);
    for (const layer of this.layers) layer.update(this.view);
  }

  public clear(): void {
    this.bushes.clear();
    for (const layer of this.layers.splice(0)) {
      layer.object.removeFromParent();
      layer.dispose();
    }
  }
}
