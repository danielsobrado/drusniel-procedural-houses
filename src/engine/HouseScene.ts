import * as THREE from 'three/webgpu';
import type { SceneLook } from '../app/Project';
import type { HouseLevel, HouseMesh, HousePart, HouseRecipe } from '../library/index';
import { createHouseWalkMap, type HouseWalkMap } from '../library/collision';
import { createHouseObject, housePartOf, type HouseBuilder, type HouseObject } from '../library/three/index';
import type { LabStage } from './LabStage';
import type { Visitable } from './OpenHouses';

const GRASS_REACH = 34;
const HIGHLIGHT_SECONDS = 0.9;

export function boxOf({ bounds }: HouseMesh): THREE.Box3 {
  return new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
}

/** One house on the stage. */
export class HouseScene {
  public readonly group = new THREE.Group();

  private house: HouseObject | null = null;
  private highlight: THREE.Mesh | null = null;
  private walk: HouseWalkMap | null = null;
  private wireframe = false;
  private building: AbortController | null = null;

  public constructor(private readonly stage: LabStage, private readonly builder: HouseBuilder) {
    stage.scene.add(this.group);
  }

  public get mesh(): HouseMesh | null {
    return this.house?.meshes[0] ?? null;
  }

  public get object(): HouseObject | null {
    return this.house;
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
    stage.ground.paint((context) => {
      context.filter = 'blur(2.2px)';
      context.beginPath();
      context.roundRect(min[0] - 0.7, min[2] - 0.7, w + 1.4, d + 2.2, 1.6);
      context.fill();
      context.lineWidth = 1.7;
      context.beginPath();
      context.moveTo(x, max[2] + 0.4);
      context.bezierCurveTo(x + 0.4, max[2] + 6, x + 5, max[2] + 9, x + 3, max[2] + 60);
      context.stroke();
      context.filter = 'none';
    });
    stage.grass.plant(Math.max(GRASS_REACH, Math.max(w, d) + 14), 1, (px, pz) => {
      const outside = Math.hypot(Math.max(min[0] - px, px - max[0], 0), Math.max(min[2] - pz, pz - max[2], 0));
      if (outside < 0.35) return true;
      const path = pz - max[2];
      const middle = x + 3.2 * Math.min(1, Math.max(0, (path - 2) / 8));
      return path > 0 && Math.abs(px - middle) < 0.75;
    });
    stage.figure.position.set(max[0] + 0.8, 0, max[2] + 0.4);
    stage.figure.rotation.y = 0.35;
    const reach = Math.hypot(w, d) / 2;
    stage.coverWithShadow(new THREE.Vector3(x, max[1] / 3, z), Math.max(4, reach + max[1] * 0.75));
    stage.invalidate();
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public setLook({ wireframe }: SceneLook): void {
    this.wireframe = wireframe;
    for (const material of this.house?.materials ?? []) (material as THREE.MeshStandardNodeMaterial).wireframe = wireframe;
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
      recipe: house.recipe, design: 'house', object: house.object,
      shut: { walk: this.walk, x: 0, z: 0, yaw: 0, reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[2], max[2])) }
    }];
  }

  private replace(next: HouseObject): void {
    this.clearFlash();
    this.house?.dispose();
    this.walk = null;
    this.house = next;
    this.group.add(next.object);
    if (this.wireframe) for (const material of next.materials) (material as THREE.MeshStandardNodeMaterial).wireframe = true;
    this.stage.invalidate();
  }

  private clearFlash(): void {
    if (!this.highlight) return;
    this.highlight.removeFromParent();
    (this.highlight.material as THREE.Material).dispose();
    this.highlight = null;
    this.stage.invalidate();
  }
}
