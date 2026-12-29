import { bindRoom } from './lighting/RoomBinding';
import * as THREE from 'three/webgpu';
import type { DoorPlace } from '../app/pathStroke';
import type { SceneLook } from '../app/Project';
import { createFootprint, type Footprint, type HouseBounds, type HouseLevel, type HouseMesh, type HouseRecipe, type HouseSketch } from '../library/index';
import { createHouseWalkMap, type HouseWalkMap } from '../library/collision';
import { createGroundContact, createHouseObject, createSunShafts, type GroundContact, type HouseBuilder, type HouseKnocks, type HouseObject, type ShaftSource } from '../library/three/index';
import { seededRandom } from '../app/villageLayout';
import { doorsOf } from './doorsOf';
import { hasOpenArch } from './openArch';
import { HouseFires } from './HouseFires';
import { distanceToFeet, placesAtFeet, wearFeet, type Standing } from './feet';
import type { LabStage } from './LabStage';
import type { Visitable } from './OpenHouses';
import { SketchView } from './SketchView';

const GRASS_REACH = 34;

export function boxOf({ bounds }: HouseMesh): THREE.Box3 {
  return new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
}

/** One house on the stage. */
export class HouseScene {
  public readonly group = new THREE.Group();

  /** The house as it is built, and in its place the one with rooms where an arch lets one see in. */
  private readonly front = new THREE.Group();
  private house: HouseObject | null = null;
  private furnishing?: Promise<void>;
  private binding?: ReturnType<typeof bindRoom>;
  private furnished: { readonly object: HouseObject; readonly source: ShaftSource } | null = null;
  /** Colours those rooms with the day; beams are for who walks in. */
  private readonly shafts = createSunShafts();
  private walk: HouseWalkMap | null = null;
  private known: readonly DoorPlace[] = [];
  /** The house whose doors were looked for. */
  private asked: HouseObject | null = null;
  private foot: { readonly footprint: Footprint; readonly contact: GroundContact } | null = null;
  private readonly clay = new SketchView();
  private readonly fires: HouseFires;
  /** A grip is held: what is finished meanwhile does not end the sketch. */
  private held = false;
  private wireframe = false;
  /** The design that stands there: another one is built from the ground, a change of it only moves what has to. */
  private design = '';
  /** Metres its ground lies over the plain. */
  private height = 0;
  private arrivals: (() => void)[] = [];
  /** What knocked against others just now, by what it is made of. */
  public onKnock: (knocks: HouseKnocks) => void = () => undefined;
  private building: AbortController | null = null;

  public constructor(private readonly stage: LabStage, private readonly builder: HouseBuilder) {
    stage.scene.add(this.group);
    this.fires = new HouseFires(stage);
    this.group.add(this.front, this.clay.group, this.fires.object);
  }

  public get mesh(): HouseMesh | null {
    return this.house?.meshes[0] ?? null;
  }

  public get object(): HouseObject | null {
    return this.house;
  }

  /** The house that stands there, and what it was made from. */
  public get finished(): { readonly recipe: HouseRecipe; readonly bounds: HouseBounds } | null {
    const { mesh, house } = this;
    return mesh && house ? { recipe: house.recipe, bounds: mesh.bounds } : null;
  }

  /** Marks the side of the house that will be pulled by its outline. The house stays on stage until the first sketch. */
  public beginSketch(outline: readonly (readonly [number, number, number])[]): void {
    this.held = true;
    this.clay.remember(outline);
  }

  /** A clay model, or a bare frame of beams, in place of the house for as long as its size is not settled. Nothing else changes. */
  public sketch(sketch: HouseSketch | null, room: HouseBounds, framed: boolean): void {
    this.clay.show(sketch, room, framed);
    this.showFront(false);
  }

  /** The size is settled: the sketch stays until the house of that size takes its place. */
  public releaseSketch(): void {
    this.held = false;
  }

  /** The house as it was built, again. */
  public endSketch(): void {
    this.held = false;
    this.clay.clear();
    this.showFront(true);
  }

  private showFront(shown: boolean): void {
    this.front.visible = shown;
    // Nothing burns before the last log lies.
    this.fires.object.visible = shown && !this.moving;
    if (this.foot) this.foot.contact.mesh.visible = shown;
    this.stage.invalidate();
  }

  /** Sets the house on ground that lies so high. It gets there without a jump. */
  public lift(metres: number): void {
    if (metres === this.height) return;
    this.height = metres;
    this.stage.tasks.add(this.climb);
    this.stage.invalidate();
  }

  private readonly climb = (seconds: number): boolean => {
    const { position } = this.group;
    const left = this.height - position.y;
    const step = this.stage.still || !this.group.visible ? Math.abs(left) : Math.max(0.8, Math.abs(left) * 6) * seconds;
    position.y = Math.abs(left) <= step ? this.height : position.y + Math.sign(left) * step;
    this.stage.invalidate();
    if (position.y !== this.height) return true;
    this.stage.tasks.delete(this.climb);
    return false;
  };

  /** Its pieces are on their way. */
  public get moving(): boolean {
    return this.house?.motion?.moving ?? false;
  }

  /** Builds and shows a recipe. False when a newer one overtook it. */
  public async show(recipe: HouseRecipe, level: HouseLevel, design: string): Promise<boolean> {
    this.building?.abort();
    const building = new AbortController();
    this.building = building;
    try {
      const meshes = await this.builder.build(recipe, { levels: [level], pieces: !this.stage.still, signal: building.signal });
      if (building.signal.aborted) return false;
      // What was sketched is built from the ground; any other change of a house only moves what has to.
      const known = this.design === design && this.house?.motion && !this.clay.shown ? this.house : true;
      this.design = design;
      this.replace(createHouseObject(recipe, meshes, this.stage.still ? {} : { moving: known }));
      return true;
    } catch (error) {
      if (building.signal.aborted) return false;
      throw error;
    }
  }

  /** Builds the rooms of a house that stands open to the street, and shows them. Does nothing for any other. */
  public furnish(): Promise<void> {
    const { house, building } = this;
    if (!house || !building || this.furnished || !hasOpenArch(house.recipe)) return Promise.resolve();
    if (this.furnishing) return this.furnishing;
    const task = this.prepareRooms(house, building.signal).finally(() => {
      if (this.furnishing === task) this.furnishing = undefined;
    });
    this.furnishing = task;
    return task;
  }

  private async prepareRooms(house: HouseObject, signal: AbortSignal): Promise<void> {
    const { stage } = this;
    const bake = stage.bake;
    const current = () => !signal.aborted && this.house === house && stage.bake === bake;
    let binding: ReturnType<typeof bindRoom>;
    let object: HouseObject | undefined;
    try {
      const [mesh] = await this.builder.build(house.recipe, { interior: true, signal, bake });
      if (!current() || !mesh?.interior?.rooms.length) return;
      const walk = createHouseWalkMap(mesh);
      binding = bindRoom(stage, mesh, 0);
      object = createHouseObject(house.recipe, [mesh], { shafts: this.shafts, roomMap: binding?.map, roomBlend: binding?.blend });
      await stage.prepare(object.object);
      if (!current()) return;
      if (this.moving) await new Promise<void>((resolve) => this.arrivals.push(resolve));
      if (!current()) return;
      this.applyWireframe(object);
      this.front.add(object.object);
      this.binding = binding;
      this.furnished = { object, source: { interior: mesh.interior, walk, x: 0, y: this.height, z: 0, yaw: 0 } };
      object = undefined;
      binding = undefined;
      this.relight();
      house.object.visible = false;
      stage.invalidate();
    } catch (error) {
      if (current()) throw error;
    } finally {
      binding?.dispose();
      object?.dispose();
    }
  }

  /** The sun moved, or the weather changed. */
  public relight(): void {
    this.fires.setDusk();
    if (!this.furnished) return;
    this.shafts.aim(this.furnished.source, this.stage.sunlight);
    this.shafts.clear();
  }

  /** Shows a mesh that somebody else built. */
  public present(recipe: HouseRecipe, mesh: HouseMesh): void {
    this.replace(createHouseObject(recipe, [mesh]));
  }

  /** Lets the ground, the grass, the figure and the shadows fit the house. */
  public settle(): void {
    const { mesh, stage } = this;
    if (!mesh) return;
    const { min, max } = mesh.bounds;
    const [x, z] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
    const [w, d] = [max[0] - min[0], max[2] - min[2]];
    const feet = this.standing();
    const away = distanceToFeet(feet);
    stage.ground.paint((context) => {
      context.filter = 'blur(2.2px)';
      wearFeet(context, feet, 0.5);
      context.lineWidth = 1.7;
      context.beginPath();
      context.moveTo(x, max[2] + 0.4);
      context.bezierCurveTo(x + 0.4, max[2] + 6, x + 5, max[2] + 9, x + 3, max[2] + 60);
      context.stroke();
      context.filter = 'none';
    });
    stage.grass.plant(Math.max(GRASS_REACH, Math.max(w, d) + 14), 1, (px, pz) => {
      if (away(px, pz) < 0.14) return true;
      const path = pz - max[2];
      const middle = x + 3.2 * Math.min(1, Math.max(0, (path - 2) / 8));
      return path > -0.5 && Math.abs(px - middle) < 0.75;
    }, placesAtFeet(feet, 1500, seededRandom(4)).filter(([px, pz]) => pz < max[2] - 0.3 || Math.abs(px - x) > 0.9));
    stage.figure.position.set(max[0] + 0.8, 0, max[2] + 0.4);
    stage.figure.rotation.y = 0.35;
    const reach = Math.hypot(w, d) / 2;
    stage.coverWithShadow(new THREE.Vector3(x, max[1] / 3, z), Math.max(4, reach + max[1] * 0.75));
    stage.invalidate();
  }

  /** The house on the ground, for what grows and lies round it. */
  public standing(): Standing[] {
    return this.foot ? [{ footprint: this.foot.footprint, x: 0, z: 0, yaw: 0 }] : [];
  }

  /** The doors at the foot of the house, as far as they are known; `findDoors` looks for them. */
  public get doors(): readonly DoorPlace[] {
    return this.known;
  }

  /** Learns where the doors are. Some houses only tell when they are built with their rooms, which takes a moment once. */
  public async findDoors(): Promise<void> {
    const { house, building } = this;
    if (!house || !building || this.asked === house) return;
    this.asked = house;
    const named = doorsOf(house.meshes[0] as HouseMesh);
    if (named) {
      this.known = named;
      return;
    }
    try {
      const [mesh] = await this.builder.build(house.recipe, { interior: true, signal: building.signal });
      if (this.house === house && mesh) this.known = doorsOf(mesh) ?? [];
    } catch (error) {
      if (!building.signal.aborted) throw error;
    }
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public setLook({ wireframe }: SceneLook): void {
    this.wireframe = wireframe;
    for (const shown of [this.house, this.furnished?.object]) if (shown) this.applyWireframe(shown);
    this.stage.invalidate();
  }

  /** The house for a walk, which opens it. */
  public visitables(): Visitable[] {
    const { mesh, house } = this;
    if (!mesh || !house) return [];
    this.walk ??= createHouseWalkMap(mesh);
    const { min, max } = mesh.bounds;
    return [{
      recipe: house.recipe, design: 'house', object: this.front,
      shut: { walk: this.walk, x: 0, y: this.height, z: 0, yaw: 0, reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[2], max[2])) }
    }];
  }

  private replace(next: HouseObject): void {
    this.house?.dispose();
    this.furnishing = undefined;
    this.binding?.dispose();
    this.binding = undefined;
    this.furnished?.object.dispose();
    this.furnished = null;
    this.foot?.contact.dispose();
    this.known = [];
    this.walk = null;
    this.house = next;
    this.front.add(next.object);
    if (next.motion) this.stage.tasks.add(this.move);
    const footprint = createFootprint(next.meshes[0] as HouseMesh);
    this.foot = { footprint, contact: createGroundContact(footprint) };
    this.group.add(this.foot.contact.mesh);
    this.applyWireframe(next);
    this.fires.light(next.meshes[0] as HouseMesh);
    // A house that was still being built when the next pull began waits behind the sketch.
    if (this.held && this.clay.shown) this.showFront(false);
    else if (this.held) this.stage.invalidate();
    else this.endSketch();
  }

  private readonly move = (seconds: number): boolean => {
    const step = this.house?.motion?.advance(this.stage.still ? 1e3 : seconds);
    this.stage.invalidate();
    if (step && this.group.visible && !this.stage.still) this.onKnock(step.knocks);
    if (step?.moving) return true;
    this.stage.tasks.delete(this.move);
    this.fires.object.visible = this.front.visible;
    for (const resolve of this.arrivals.splice(0)) resolve();
    return false;
  };

  private applyWireframe({ materials }: HouseObject): void {
    for (const material of materials) (material as THREE.MeshStandardNodeMaterial).wireframe = this.wireframe;
  }
}
