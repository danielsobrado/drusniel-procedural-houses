import * as THREE from 'three/webgpu';
import { biomeOf, type VillageLook } from '../app/Project';
import { Shelf } from './Shelf';
import { matchPresets } from '../app/peoples';
import { FLAT_LAND, shapeLand, type Land, type Pad } from '../app/land';
import { distanceToLine, planVillage, seededRandom, type Footprint, type Placement, type VillagePlan } from '../app/villageLayout';
import { LAB, type GroundId, type TownLook } from '../config/labConfig';
import { createHouseWalkMap, type HouseWalkMap } from '../library/collision';
import { createFootprint, siteKey, type Footprint as Foot, type HouseLevel, type HouseMesh, type HouseSite } from '../library/index';
import { meshBytes } from '../library/HouseMesh';
import { labRecipe } from '../app/labRecipe';
import { createGroundContact, createSettlement, createHouseObject, type GroundContact, type HouseBuilder, type HouseObject } from '../library/three/index';
import { distanceToFeet, placesAtFeet, wearFeet } from './feet';
import type { LabStage } from './LabStage';
import { FireGlow } from './FireGlow';
import { lampLevel } from './lighting/windowSchedule';
import { firesOf } from './HouseFires';
import { Smoke, type SmokeSource } from './Smoke';
import type { Visitable } from './OpenHouses';
import type { TownCompany } from './TownCompany';

const LEVELS: readonly HouseLevel[] = ['near', 'middle', 'far'];
/** More designs look livelier and take longer. */
const MOST_DESIGNS = 7;
const MOST_PROPS = 4;
/** Designs that carry a flame: how far below their top it burns, how far it shines, and how much it smokes. */
const FLAMES: readonly (readonly [name: RegExp, below: number, size: number, smoke: number])[] = [[/brazier/u, 0.17, 1.45, 0.35], [/torch|lantern/u, 0.3, 1, 0]];
/** Hearths that are lit. */
const LIT = 0.75;

interface Design {
  readonly name: string;
  readonly house: HouseObject;
  readonly footprint: Footprint;
  readonly height: number;
  walk: HouseWalkMap | null;
  readonly foot: Foot;
  readonly bytes: number;
  dispose(): void;
  readonly contact: GroundContact;
}

/** The trees, plants and earth of a place, among the people's own rocks and paving. */
function townIn(look: TownLook, site: HouseSite | null): TownLook {
  if (!site) return look;
  const { trees, plants, ground } = biomeOf(site);
  return { ...look, trees, plants, land: ground as GroundId };
}

/** A village of one people: some designs, each built once and set down several times. */
export class VillageScene {
  public readonly group = new THREE.Group();

  private soil: GroundId = 'grass';
  private readonly designs = new Map<string, Design>();
  /** Designs of villages that were shown before. */
  private readonly shelf: Shelf<Design>;
  private readonly placed: { readonly design: Design; readonly placement: Placement; /** Metres its ground lies above the plaza. */ readonly y: number; readonly object: { visible: boolean } }[] = [];
  private settlement?: ReturnType<typeof createSettlement>;
  private plan: VillagePlan | null = null;
  private shape = FLAT_LAND;
  private building: AbortController | null = null;
  private windowDusk = -1;
  private readonly fires = new FireGlow();
  private readonly smoke = new Smoke();
  private town: TownCompany | null = null;
  private filling: AbortController | null = null;

  public constructor(private readonly stage: LabStage, private readonly builder: HouseBuilder, megabytesAtHand: number) {
    this.shelf = new Shelf(megabytesAtHand * 1e6);
    stage.scene.add(this.group);
    this.group.add(this.fires.object, this.smoke.object);
    this.group.visible = false;
    stage.beforeDrawing.add((camera) => {
      if (this.group.visible) this.settlement?.update(camera, stage.renderer.domElement.height);
    });
    stage.tasks.add((seconds) => {
      if (!this.group.visible || !this.town) return false;
      this.fires.update(stage.still ? 0 : seconds, stage.camera);
      this.smoke.update(stage.still ? 0 : seconds);
      this.town.update(stage.still ? 0 : seconds, stage.camera);
      return !stage.still;
    });
  }

  public get houses(): number {
    return this.plan?.houses.length ?? 0;
  }

  public get land(): Land {
    return this.shape;
  }

  /** Bytes of the designs that stand, and of those kept for later. */
  public get memory(): { readonly standing: number; readonly atHand: number } {
    return { standing: (this.settlement?.proxyStats.bytes ?? 0) + [...this.designs.values()].reduce((sum, { bytes }) => sum + bytes, 0), atHand: this.shelf.bytes };
  }

  public get designCount(): number {
    return this.designs.size;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    // Who looks at one house needs no villages on the graphics card; the builder still has their meshes.
    if (!visible) this.shelf.clear();
    this.stage.ground.setLand(visible ? this.shape : FLAT_LAND);
    this.stage.display.setDof(visible);
    this.pave(visible);
  }

  public cancel(): void {
    this.building?.abort();
  }

  /** Builds what is missing and lays the village out. False when a newer order overtook it. */
  public async show(look: VillageLook, site: HouseSite | null, onProgress: (done: number, all: number) => void): Promise<boolean> {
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
    const names = (ids: readonly string[]): string[] => ids.map((id, index) => `${id}@${seed + index}@${siteKey(site)}`);
    const houses = names(pick(people.houses, Math.min(MOST_DESIGNS, Math.ceil(look.houses / 2) + 1)));
    const centre = names(pick(people.centre, 1));
    const props = names(pick(people.props, MOST_PROPS));
    const wanted = new Set([...houses, ...centre, ...props]);
    for (const name of wanted) {
      const kept = this.designs.has(name) ? undefined : this.shelf.take(name);
      if (kept) this.designs.set(name, kept);
    }
    let done = [...wanted].filter((name) => this.designs.has(name)).length;
    onProgress(done, wanted.size);
    try {
      await Promise.all([...wanted].filter((name) => !this.designs.has(name)).map(async (name) => {
        const design = await this.build(name, site, signal);
        if (signal.aborted) {
          design.dispose();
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
      this.designs.delete(name);
      this.shelf.put(name, design);
    }
    const of = (list: readonly string[]): Design[] => list.map((name) => this.designs.get(name) as Design);
    this.layOut(look, of(houses), of(centre)[0], of(props));
    return true;
  }

  /** Ground, grass and shadows for the village. */
  public settle(): void {
    const { plan, stage } = this;
    if (!plan) return;
    const feet = this.placed.map(({ design, placement: { x, z, yaw } }) => ({ footprint: design.foot, x, z, yaw }));
    const edgeNoise = (x: number, z: number): number =>
      Math.sin(x * 0.72 + z * 0.43) * 0.52 +
      Math.cos(x * 1.35 - z * 1.18) * 0.28 +
      Math.sin(x * 2.55 + z * 2.05) * 0.14;
    const plazaRadius = Math.max(0.25, plan.plaza - 4.1);
    stage.ground.paint((context) => {
      context.filter = 'blur(4.6px)';
      context.beginPath();
      const steps = 48;
      for (let i = 0; i <= steps; i += 1) {
        const a = (i / steps) * Math.PI * 2;
        const r = plazaRadius + edgeNoise(Math.cos(a) * plazaRadius, Math.sin(a) * plazaRadius) * 1.25;
        const px = Math.cos(a) * r;
        const pz = Math.sin(a) * r;
        if (i === 0) context.moveTo(px, pz);
        else context.lineTo(px, pz);
      }
      context.closePath();
      context.fill();
      for (const { points, width } of plan.streets) {
        context.lineWidth = width * 0.44;
        context.beginPath();
        points.forEach(([x, z], index) => (index === 0 ? context.moveTo(x, z) : context.lineTo(x, z)));
        context.stroke();
      }
      context.filter = 'blur(5.8px)';
      wearFeet(context, feet, 0.02);
      context.filter = 'none';
    });
    const away = distanceToFeet(feet);
    const troddenDepth = (x: number, z: number): number => {
      const wobble = edgeNoise(x, z);
      let nearest = Math.hypot(x, z) - (Math.max(0, plan.plaza - 4.1) + wobble * 1.25);
      for (const { points, width } of plan.streets) {
        nearest = Math.min(nearest, distanceToLine(points, x, z) - (width * 0.22 + wobble * 0.45));
      }
      return nearest;
    };
    const trodden = (x: number, z: number, feather = 2.25): boolean => {
      const depth = troddenDepth(x, z);
      if (depth <= -feather) return true;
      if (depth >= feather) return false;
      const t = (depth + feather) / (feather * 2);
      const hash = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      const speck = hash - Math.floor(hash);
      return speck > t * t * (3 - 2 * t);
    };
    const rim = placesAtFeet(feet, 14000, seededRandom(4)).filter(([x, z]) => troddenDepth(x, z) > -1.8);
    stage.grass.plant(plan.radius + 12, 1, (x, z) => trodden(x, z) || away(x, z) < 0.05, rim, this.shape);
    stage.figure.position.set(plan.plaza * 0.55, this.shape.at(plan.plaza * 0.55, plan.plaza * 0.55), plan.plaza * 0.55);
    stage.figure.rotation.y = 0.6;
    stage.coverWithShadow(new THREE.Vector3(0, 3, 0), plan.radius + 8);
    stage.invalidate();
  }

  /** Brings the people, trees, rocks and ground of the land. Their code is loaded with the first village. */
  public async fill(look: VillageLook, site: HouseSite | null): Promise<void> {
    const { plan, stage } = this;
    if (!plan) return;
    const land = townIn(LAB.towns[look.people], site);
    this.filling?.abort();
    const filling = new AbortController();
    this.filling = filling;
    if (!this.town) {
      const { createTown } = await import('../../town/index');
      if (!this.town) {
        this.town = createTown(stage.renderer, (work) => stage.alone(work));
        this.group.add(this.town.object);
      }
      if (filling.signal.aborted) return;
    }
    this.setWeather();
    const away = distanceToFeet(this.placed.map(({ design, placement: { x, z, yaw } }) => ({ footprint: design.foot, x, z, yaw })));
    const palette = LAB.palettes[LAB.peoples[look.people].palette] ?? null;
    try {
      if (!(await this.town.settle({ look: land, palette, plan, seed: look.seed, folk: look.folk, greenery: look.greenery, away, land: this.shape }, filling.signal))) return;
    } catch (error) {
      if (filling.signal.aborted) return;
      throw error;
    }
    this.soil = land.land;
    this.pave(this.group.visible);
    stage.invalidate();
  }

  /** How long the last town took, by part. */
  public get filledIn(): Readonly<Record<string, number>> {
    return this.town?.took ?? {};
  }

  /** The sun moved, or the weather changed. */
  public setWeather(): void {
    const { snow, wet, dusk } = this.stage.weather;
    if (dusk !== this.windowDusk) {
      this.windowDusk = dusk;
      this.settlement?.refreshWindows();
    }
    this.fires.setDusk(this.stage.weather.dusk);
    this.smoke.setDusk(this.stage.weather.dusk);
    this.stage.grass.setSun(this.stage.sunlight.from);
    this.stage.grass.setDusk(dusk);
    this.town?.setWeather({ snow, wet, sun: this.stage.sunlight.from });
  }

  /** Lays the town's own earth and paving, and takes them up when something else is on stage. */
  private pave(shown: boolean): void {
    const ground = this.town?.ground;
    this.stage.ground.setTown(shown && ground && this.plan ? { ...ground, land: this.soil, reach: this.plan.radius } : null);
  }

  /** The heart of the village, for the camera. */
  public box(): THREE.Box3 {
    const reach = (this.plan?.radius ?? 20) * 0.52;
    return new THREE.Box3(new THREE.Vector3(-reach, 0, -reach), new THREE.Vector3(reach, 9, reach));
  }

  /** Every house, stall and cart for a walk, which opens those that have an inside. */
  public visitables(): Visitable[] {
    return this.placed.map(({ design, placement, y, object }) => {
      design.walk ??= createHouseWalkMap(design.house.meshes[1] ?? (design.house.meshes[0] as HouseObject['meshes'][number]));
      const { min, max } = design.footprint;
      return {
        recipe: design.house.recipe, design: design.name, object, shell: design.house.meshes[1] ?? design.house.meshes[0],
        shut: { walk: design.walk, x: placement.x, y, z: placement.z, yaw: placement.yaw, reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[1], max[1])) }
      };
    });
  }

  /** Where a walker starts: some way up a street, looking down to the plaza. */
  public entrance(): { x: number; z: number; yaw: number } {
    const [x, z] = this.plan?.streets[0]?.points[5] ?? [0, 24];
    return { x, z, yaw: Math.atan2(x, z) };
  }

  private async build(name: string, site: HouseSite | null, signal: AbortSignal): Promise<Design> {
    const [id, seed] = name.split('@') as [string, string];
    const recipe = labRecipe(id, { seed: Number(seed) }, site);
    const meshes = await this.builder.build(recipe, { levels: LEVELS, signal });
    const { min, max } = (meshes[0] as (typeof meshes)[number]).bounds;
    const foot = createFootprint((meshes[1] ?? meshes[0]) as HouseMesh);
    const house = createHouseObject(recipe, meshes);
    const contact = createGroundContact(foot);
    return {
      name, house, bytes: meshes.reduce((sum, mesh) => sum + meshBytes(mesh), 0),
      dispose: () => {
        house.dispose();
        contact.dispose();
      },
      footprint: { min: [min[0], min[2]], max: [max[0], max[2]] }, height: max[1], walk: null, foot, contact
    };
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
    const standing = [...(centre ? [{ design: centre, placement: { design: 0, x: 0, z: 0, yaw: 0 } }] : []), ...this.plan.houses.map((placement) => ({ design: houses[placement.design] as Design, placement }))];
    const small = this.plan.props.map((placement) => ({ design: props[placement.design] as Design, placement }));
    const pad = ({ design: { footprint }, placement }: (typeof small)[number]): Pad => ({ footprint, placement });
    this.shape = shapeLand({ plan: this.plan, houses: standing.map(pad), props: small.map(pad), hills: look.hills, seed: look.seed });
    for (const { design, placement } of [...standing, ...small]) this.placed.push({ design, placement, y: this.shape.at(placement.x, placement.z), object: { visible: true } });
    this.raise();
    this.refreshLights(look.seed);
  }

  /** Sets fire to what burns, and to most hearths. */
  public refreshLights(seed: number): void {
    this.settlement?.refreshWindows();
    const random = seededRandom(seed * 13 + 5);
    const burning = this.placed.flatMap(({ design: { name, height }, placement: { x, z }, y }) => {
      const flame = FLAMES.find(([pattern]) => pattern.test(name));
      return flame ? [{ x, y: y + height - flame[1], z, size: flame[2], smoke: flame[3], open: !name.includes('lantern') }] : [];
    });
    const own = this.placed.map(({ design, placement: { x, z, yaw }, y }) => firesOf(design.house.meshes[0] as HouseMesh, { x, y, z, yaw }));
    this.fires.set([...burning, ...own.flatMap((fires) => fires.burning)], this.shape, this.placed.map(({design,placement,y}) => ({...placement,y,parts: design.house.meshes[0]!.parts})));
    this.fires.setDusk(this.stage.weather.dusk);
    const hearths = this.placed.flatMap(({ design, placement: { x, z, yaw }, y: ground }): SmokeSource[] => {
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      return (design.house.meshes[0]?.chimneys ?? []).filter(() => random() < LIT)
        .map(([u, y, v]) => ({ x: x + u * cos + v * sin, y: ground + y, z: z - u * sin + v * cos, size: 0.8 + random() * 0.4 }));
    });
    this.smoke.set([...hearths, ...own.flatMap((fires) => fires.smoking), ...burning.filter(({ smoke }) => smoke > 0).map(({ x, y, z, smoke }) => ({ x, y: y + 0.3, z, size: smoke }))]);
  }

  private raise(): void {
    const designs = [...this.designs.values()].map(design => {
      const copies = this.placed.filter(item => item.design === design);
      return { design, copies };
    }).filter(({copies}) => copies.length > 0);
    const settlement = createSettlement(designs.map(({design,copies}) => ({
      house: design.house,
      copies: copies.map(({placement,y}) => ({ ...placement, y })),
      contact: design.contact,
      windowLevel: index => {
        const { x,z } = copies[index]!.placement;
        return lampLevel(design.house.recipe.seed, x,z,this.stage.weather.dusk);
      }
    })), { renderer: this.stage.renderer, defer: true, onReady: () => this.stage.look() });
    designs.forEach(({copies},index) => copies.forEach(({object},copy) => {
      let shown = true;
      Object.defineProperty(object, 'visible', { get: () => shown, set: (on: boolean) => settlement.show(index, copy, (shown = on)) });
    }));
    this.group.add(settlement.object);
    this.settlement = settlement;
  }

  private clear(): void {
    this.settlement?.dispose();
    this.settlement = undefined;
    this.placed.length = 0;
    this.plan = null;
    this.shape = FLAT_LAND;
    this.stage.invalidate();
  }
}
