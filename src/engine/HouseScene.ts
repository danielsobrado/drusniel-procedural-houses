import * as THREE from 'three/webgpu';
import type { SceneLook } from '../app/Project';
import { createFootprint, type Footprint, type HouseBounds, type HouseLevel, type HouseMesh, type HousePart, type HouseRecipe, type HouseSketch } from '../library/index';
import { createHouseWalkMap, type HouseWalkMap } from '../library/collision';
import { createGroundContact, createHouseObject, createSunShafts, housePartOf, type GroundContact, type HouseBuilder, type HouseObject, type ShaftSource } from '../library/three/index';
import { seededRandom } from '../app/villageLayout';
import { hasOpenArch } from './openArch';
import { distanceToFeet, placesAtFeet, wearFeet, type Standing } from './feet';
import type { LabStage } from './LabStage';
import type { Visitable } from './OpenHouses';
import { SketchView } from './SketchView';

const GRASS_REACH = 34;
const HIGHLIGHT_SECONDS = 0.9;

export function boxOf({ bounds }: HouseMesh): THREE.Box3 {
  return new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
}

/** One house on the stage. */
export class HouseScene {
  public readonly group = new THREE.Group();

  /** The house as it is built, and in its place the one with rooms where an arch lets one see in. */
  private readonly front = new THREE.Group();
  private house: HouseObject | null = null;
  private furnished: { readonly object: HouseObject; readonly source: ShaftSource } | null = null;
  /** Colours those rooms with the day; beams are for who walks in. */
  private readonly shafts = createSunShafts();
  private highlight: THREE.Mesh | null = null;
  private walk: HouseWalkMap | null = null;
  private foot: { readonly footprint: Footprint; readonly contact: GroundContact } | null = null;
  private readonly clay = new SketchView();
  /** A grip is held: what is finished meanwhile does not end the sketch. */
  private held = false;
  private wireframe = false;
  private building: AbortController | null = null;

  public constructor(private readonly stage: LabStage, private readonly builder: HouseBuilder) {
    stage.scene.add(this.group);
    this.group.add(this.front, this.clay.group);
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

  /** Marks the side of the house that will be pulled along an axis. The house stays on stage until the first sketch. */
  public beginSketch(room: HouseBounds, axis: 0 | 1 | 2): void {
    this.held = true;
    this.clay.remember(room, axis);
  }

  /** A clay model in place of the house, for as long as its size is not settled. Nothing else changes. */
  public sketch(sketch: HouseSketch | null, room: HouseBounds): void {
    this.clay.show(sketch, room);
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
    if (this.foot) this.foot.contact.mesh.visible = shown;
    this.stage.invalidate();
  }

  /** Builds and shows a recipe. False when a newer one overtook it. */
  public async show(recipe: HouseRecipe, level: HouseLevel, regions: boolean): Promise<boolean> {
    this.building?.abort();
    const building = new AbortController();
    this.building = building;
    try {
      const meshes = await this.builder.build(recipe, { levels: [level], components: regions, signal: building.signal });
      if (building.signal.aborted) return false;
      this.replace(createHouseObject(recipe, meshes));
      return true;
    } catch (error) {
      if (building.signal.aborted) return false;
      throw error;
    }
  }

  /** Builds the rooms of a house that stands open to the street, and shows them. Does nothing for any other. */
  public async furnish(): Promise<void> {
    const { house, building, stage } = this;
    if (!house || !building || this.furnished || !hasOpenArch(house.recipe)) return;
    const { signal } = building;
    try {
      const [mesh] = await this.builder.build(house.recipe, { interior: true, signal });
      if (signal.aborted || !mesh?.interior?.rooms.length) return;
      const object = createHouseObject(house.recipe, [mesh], { shafts: this.shafts });
      const furnished = { object, source: { interior: mesh.interior, walk: createHouseWalkMap(mesh), x: 0, z: 0, yaw: 0 } };
      await stage.renderer.compileAsync(object.object, stage.camera, stage.scene);
      if (signal.aborted) {
        object.dispose();
        return;
      }
      this.furnished = furnished;
      this.relight();
      house.object.visible = false;
      this.front.add(object.object);
      this.applyWireframe(object);
      stage.invalidate();
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  /** The sun moved, or the weather changed. */
  public relight(): void {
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

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public setLook({ wireframe }: SceneLook): void {
    this.wireframe = wireframe;
    for (const shown of [this.house, this.furnished?.object]) if (shown) this.applyWireframe(shown);
    this.stage.invalidate();
  }

  /** The part under a point of the canvas, in -1..1. */
  public pick(pointer: THREE.Vector2): HousePart | undefined {
    const caster = new THREE.Raycaster();
    caster.setFromCamera(pointer, this.stage.camera);
    const [hit] = caster.intersectObjects(this.group.children, true).filter(({ object }) => object !== this.highlight);
    return hit && housePartOf(hit.object);
  }

  /** Lights a painted region up for a moment. */
  public flash(region: string): void {
    this.clearFlash();
    const found = this.house?.object.children.filter((child) => housePartOf(child)?.region?.id === region) as THREE.Mesh[] | undefined;
    if (!found?.length) return;
    const material = new THREE.MeshBasicNodeMaterial({ color: '#8fc1d4', transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const highlight = new THREE.Mesh(undefined, material);
    highlight.geometry.dispose();
    highlight.geometry = (found[0] as THREE.Mesh).geometry;
    for (const other of found.slice(1)) highlight.add(new THREE.Mesh(other.geometry, material));
    this.group.add(highlight);
    this.highlight = highlight;
    let left = HIGHLIGHT_SECONDS;
    const fade = (seconds: number): boolean => {
      left -= seconds;
      material.opacity = Math.max(0, 0.6 * (left / HIGHLIGHT_SECONDS));
      if (left > 0 && this.highlight === highlight) return true;
      this.stage.tasks.delete(fade);
      if (this.highlight === highlight) this.clearFlash();
      return false;
    };
    this.stage.tasks.add(fade);
  }

  /** The house for a walk, which opens it. */
  public visitables(): Visitable[] {
    const { mesh, house } = this;
    if (!mesh || !house) return [];
    this.walk ??= createHouseWalkMap(mesh);
    const { min, max } = mesh.bounds;
    return [{
      recipe: house.recipe, design: 'house', object: this.front,
      shut: { walk: this.walk, x: 0, z: 0, yaw: 0, reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[2], max[2])) }
    }];
  }

  private replace(next: HouseObject): void {
    this.clearFlash();
    this.house?.dispose();
    this.furnished?.object.dispose();
    this.furnished = null;
    this.foot?.contact.dispose();
    this.walk = null;
    this.house = next;
    this.front.add(next.object);
    const footprint = createFootprint(next.meshes[0] as HouseMesh);
    this.foot = { footprint, contact: createGroundContact(footprint) };
    this.group.add(this.foot.contact.mesh);
    this.applyWireframe(next);
    // A house that was still being built when the next pull began waits behind the sketch.
    if (this.held && this.clay.shown) this.showFront(false);
    else if (this.held) this.stage.invalidate();
    else this.endSketch();
  }

  private applyWireframe({ materials }: HouseObject): void {
    for (const material of materials) (material as THREE.MeshStandardNodeMaterial).wireframe = this.wireframe;
  }

  private clearFlash(): void {
    if (!this.highlight) return;
    this.highlight.removeFromParent();
    (this.highlight.material as THREE.Material).dispose();
    this.highlight = null;
    this.stage.invalidate();
  }
}
