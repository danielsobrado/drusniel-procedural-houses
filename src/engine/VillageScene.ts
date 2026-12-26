import * as THREE from 'three/webgpu';
import type { VillageLook } from '../app/Project';
import { matchPresets } from '../app/peoples';
import { distanceToLine, outlinesMeet, cornersOf, planVillage, seededRandom, type Footprint, type Placement, type VillagePlan } from '../app/villageLayout';
import { LAB } from '../config/labConfig';
import { createHouseWalkMap, type HouseWalkMap } from '../library/collision';
import type { HouseLevel } from '../library/index';
import { createHouseRecipe } from '../library/presets';
import { createHouseObject, type HouseBuilder, type HouseObject } from '../library/three/index';
import type { LabStage } from './LabStage';
import type { Visitable } from './OpenHouses';

const LEVELS: readonly HouseLevel[] = ['near', 'middle', 'far'];
/** More designs look livelier and take longer. */
const MOST_DESIGNS = 7;
const MOST_PROPS = 4;

interface Design {
  readonly name: string;
  readonly house: HouseObject;
  readonly footprint: Footprint;
  readonly height: number;
  walk: HouseWalkMap | null;
}

/** A village of one people: some designs, each built once and set down several times. */
export class VillageScene {
  public readonly group = new THREE.Group();

  private readonly designs = new Map<string, Design>();
  private readonly placed: { readonly design: Design; readonly placement: Placement; readonly object: THREE.Object3D }[] = [];
  private plan: VillagePlan | null = null;
  private building: AbortController | null = null;

  public constructor(private readonly stage: LabStage, private readonly builder: HouseBuilder) {
    stage.scene.add(this.group);
    this.group.visible = false;
  }

  public get houses(): number {
    return this.plan?.houses.length ?? 0;
  }

  public get designCount(): number {
    return this.designs.size;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public cancel(): void {
    this.building?.abort();
  }

  /** Builds what is missing and lays the village out. False when a newer order overtook it. */
  public async show(look: VillageLook, onProgress: (done: number, all: number) => void): Promise<boolean> {
    this.building?.abort();
    const building = new AbortController();
    this.building = building;
    const { signal } = building;
    const people = LAB.peoples[look.people];
    const random = seededRandom(look.seed * 31 + 7);
    const pick = (patterns: readonly string[], most: number): string[] => {
      const ids = matchPresets(patterns);
      const picked: string[] = [];
      while (ids.length > 0 && picked.length < most) picked.push(...ids.splice(Math.floor(random() * ids.length), 1));
      return picked;
    };
    const seed = 1 + Math.floor(random() * 90000);
    const names = (ids: readonly string[]): string[] => ids.map((id, index) => `${id}@${seed + index}`);
    const houses = names(pick(people.houses, Math.min(MOST_DESIGNS, Math.ceil(look.houses / 2) + 1)));
    const centre = names(pick(people.centre, 1));
    const props = names(pick(people.props, MOST_PROPS));
    const wanted = new Set([...houses, ...centre, ...props]);
    let done = [...wanted].filter((name) => this.designs.has(name)).length;
    onProgress(done, wanted.size);
    try {
      await Promise.all([...wanted].filter((name) => !this.designs.has(name)).map(async (name) => {
        const design = await this.build(name, signal);
        if (signal.aborted) {
          design.house.dispose();
          return;
        }
        this.designs.set(name, design);
        done += 1;
        onProgress(done, wanted.size);
      }));
    } catch (error) {
      if (signal.aborted) return false;
      throw error;
    }
    if (signal.aborted) return false;
    this.clear();
    for (const [name, design] of this.designs) {
      if (wanted.has(name)) continue;
      design.house.dispose();
      this.designs.delete(name);
    }
    const of = (list: readonly string[]): Design[] => list.map((name) => this.designs.get(name) as Design);
    this.layOut(look, of(houses), of(centre)[0], of(props));
    return true;
  }

  /** Ground, grass and shadows for the village. */
  public settle(): void {
    const { plan, stage } = this;
    if (!plan) return;
    stage.ground.paint((context) => {
      context.filter = 'blur(1.6px)';
      context.beginPath();
      context.arc(0, 0, plan.plaza - 0.6, 0, Math.PI * 2);
      context.fill();
      for (const { points, width } of plan.streets) {
        context.lineWidth = width * 0.86;
        context.beginPath();
        points.forEach(([x, z], index) => (index === 0 ? context.moveTo(x, z) : context.lineTo(x, z)));
        context.stroke();
      }
      for (const { design, placement } of this.placed) {
        const corners = cornersOf(design.footprint, placement, 0.35);
        context.beginPath();
        for (const [x, z] of corners) context.lineTo(x, z);
        context.fill();
      }
      context.filter = 'none';
    });
    const outlines = this.placed.map(({ design, placement }) => ({ outline: cornersOf(design.footprint, placement, 0.25), placement }));
    stage.grass.plant(plan.radius + 12, 1, (x, z) => {
      if (Math.hypot(x, z) < plan.plaza - 0.6) return true;
      if (plan.streets.some(({ points, width }) => distanceToLine(points, x, z) < width * 0.42)) return true;
      const spot = [[x - 0.05, z - 0.05], [x + 0.05, z - 0.05], [x + 0.05, z + 0.05], [x - 0.05, z + 0.05]] as const;
      return outlines.some(({ outline, placement }) => Math.hypot(placement.x - x, placement.z - z) < 24 && outlinesMeet(outline, spot));
    });
    stage.figure.position.set(plan.plaza * 0.55, 0, plan.plaza * 0.55);
    stage.figure.rotation.y = 0.6;
    stage.coverWithShadow(new THREE.Vector3(0, 3, 0), plan.radius + 8);
    stage.invalidate();
  }

  /** The heart of the village, for the camera. */
  public box(): THREE.Box3 {
    const reach = (this.plan?.radius ?? 20) * 0.52;
    return new THREE.Box3(new THREE.Vector3(-reach, 0, -reach), new THREE.Vector3(reach, 9, reach));
  }

  /** Every house, stall and cart for a walk, which opens those that have an inside. */
  public visitables(): Visitable[] {
    return this.placed.map(({ design, placement, object }) => {
      design.walk ??= createHouseWalkMap(design.house.meshes[1] ?? (design.house.meshes[0] as HouseObject['meshes'][number]));
      const { min, max } = design.footprint;
      return {
        recipe: design.house.recipe, design: design.name, object,
        shut: { walk: design.walk, x: placement.x, z: placement.z, yaw: placement.yaw, reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[1], max[1])) }
      };
    });
  }

  /** Where a walker starts: some way up a street, looking down to the plaza. */
  public entrance(): { x: number; z: number; yaw: number } {
    const [x, z] = this.plan?.streets[0]?.points[5] ?? [0, 24];
    return { x, z, yaw: Math.atan2(x, z) };
  }

  private async build(name: string, signal: AbortSignal): Promise<Design> {
    const [id, seed] = name.split('@') as [string, string];
    const recipe = createHouseRecipe(id, { seed: Number(seed) });
    const meshes = await this.builder.build(recipe, { levels: LEVELS, signal });
    const { min, max } = (meshes[0] as (typeof meshes)[number]).bounds;
    return { name, house: createHouseObject(recipe, meshes), footprint: { min: [min[0], min[2]], max: [max[0], max[2]] }, height: max[1], walk: null };
  }

  private layOut(look: VillageLook, houses: Design[], centre: Design | undefined, props: Design[]): void {
    this.plan = planVillage({
      houses: houses.map(({ footprint }) => footprint),
      centre: centre?.footprint,
      props: props.map(({ footprint }) => footprint),
      count: look.houses,
      spacing: look.spacing,
      propShare: look.props,
      seed: look.seed
    });
    if (centre) this.place(centre, { design: 0, x: 0, z: 0, yaw: 0 });
    for (const placement of this.plan.houses) this.place(houses[placement.design] as Design, placement);
    for (const placement of this.plan.props) this.place(props[placement.design] as Design, placement);
  }

  private place(design: Design, placement: Placement): void {
    // Copies share geometry and materials with the design, which owns them.
    const copy = design.house.object.clone();
    copy.position.set(placement.x, 0, placement.z);
    copy.rotation.y = placement.yaw;
    this.group.add(copy);
    this.placed.push({ design, placement, object: copy });
  }

  private clear(): void {
    this.group.clear();
    this.placed.length = 0;
    this.plan = null;
    this.stage.invalidate();
  }
}
