import { doorsOf } from './doorsOf';
import { nearbyCasters } from './lighting/nearbyCasters';
import { bindRoom } from './lighting/RoomBinding';
import * as THREE from 'three/webgpu';
import { createHouseWalkMap, type HouseWalkMap } from '../library/collision';
import type { HouseMesh, HouseRecipe } from '../library/index';
import { createHouseObject, type HouseBuilder, type HouseObject, type ShaftSource } from '../library/three/index';
import type { LabStage } from './LabStage';
import { floorUnder, intoFrame, type Obstacle } from './walkGround';

/** A house opens when somebody comes this near its walls, in metres, and closes again this far away. */
const OPENS_AT = 14;
const CLOSES_AT = 30;
/** Houses that are open at once: the inside of one is as much as the whole outside. */
const MOST_OPEN = 3;

/** One house of a scene that can be walked into. */
export interface Visitable {
  readonly shell?: HouseMesh;
  readonly recipe: HouseRecipe;
  /** Houses with the same name are copies of one design. */
  readonly design: string;
  /** What is drawn while it is shut. */
  readonly object: { visible: boolean };
  readonly shut: Obstacle;
}

export interface OpenHouse {
  readonly house: Visitable;
  readonly mesh: HouseMesh;
  readonly source: ShaftSource;
  readonly obstacle: Obstacle;
}

/** Object3D.clone serializes enumerable user data, including every geometry array. */
function copyDesign(object: THREE.Object3D) {
  for (const child of object.children) {
    if (child.userData.housePart) Object.defineProperty(child.userData, 'housePart', { enumerable: false });
  }
  const copy = object.clone();
  copy.children.forEach((child, i) => {
    const part = object.children[i]?.userData.housePart;
    if (part) Object.defineProperty(child.userData, 'housePart', { value: part });
  });
  return copy;
}

interface Placement {
  entry: OpenHouse;
  release: () => void;
  shown: THREE.Object3D;
}

interface Design {
  upgraded?: HouseObject;
  readonly object: HouseObject;
  readonly walk: HouseWalkMap;
  users: number;
}

/** Opens the houses round a walker: builds the one with rooms behind the scenes and puts it in the place of the shut one. */
export class OpenHouses {
  private readonly open = new Map<Visitable, Placement>();
  private readonly designs = new Map<string, Design>();
  private readonly stop = new AbortController();
  private readonly plain = new Set<Visitable>();
  private readonly group = new THREE.Group();
  private solid: readonly Obstacle[];
  private pinned?: Visitable;
  private opening: Visitable | null = null;
  private readonly doors = new WeakMap<HouseMesh, ReturnType<typeof doorsOf>>();
  private direction = { x: 0, z: 0 };
  private place = { x: 0, z: 0 };

  public constructor(
    private readonly stage: LabStage,
    private readonly builder: HouseBuilder,
    private readonly houses: readonly Visitable[],
    private readonly others: readonly Obstacle[],
    private readonly onChange: (opened: OpenHouse | null, upgraded?: boolean) => void,
    private readonly onError: (error: unknown) => void
  ) {
    this.solid = [...others, ...houses.map(({ shut }) => shut)];
    stage.scene.add(this.group);
  }

  public get obstacles(): readonly Obstacle[] {
    return this.solid;
  }

  public get entries(): OpenHouse[] {
    return [...this.open.values()].map(({ entry }) => entry);
  }

  public visit(x: number, z: number, foot = 0): void {
    this.pinned = this.roomAt(x, z, foot)?.entry.house;
    const speed = Math.hypot(x - this.place.x, z - this.place.z);
    if (speed > 0) this.direction = { x: (x - this.place.x) / speed, z: (z - this.place.z) / speed };
    this.place = { x, z };
    for (const [house] of this.open) if (house !== this.pinned && this.distance(house) > CLOSES_AT) this.shut(house);
    this.openNext();
  }

  /** Where the nearest house stands that may have an inside. */
  public nearest(x: number, z: number): { x: number; z: number } | null {
    const [house] = this.houses
      .filter((one) => !this.plain.has(one))
      .sort((a, b) => Math.hypot(a.shut.x - x, a.shut.z - z) - Math.hypot(b.shut.x - x, b.shut.z - z));
    return house ? { x: house.shut.x, z: house.shut.z } : null;
  }

  public dispose(): void {
    this.stop.abort();
    for (const house of [...this.open.keys()]) this.shut(house);
    this.group.removeFromParent();
  }

  private distance({ shut }: Visitable): number {
    return Math.hypot(shut.x - this.place.x, shut.z - this.place.z) - shut.reach;
  }

  private approach(house: Visitable): number {
    const { shell, shut } = house;
    if (!shell) return this.distance(house);
    if (!this.doors.has(shell)) this.doors.set(shell, doorsOf(shell));
    const doors = this.doors.get(shell);
    if (!doors?.length) return this.distance(house);
    const [x, z] = intoFrame(shut, this.place.x, this.place.z);
    const [dx, dz] = intoFrame({ x: 0, z: 0, yaw: shut.yaw }, this.direction.x, this.direction.z);
    let best = Infinity;
    for (const door of doors) {
      const u = door.x - x,
        v = door.z - z;
      const d = Math.hypot(u, v);
      const toward = (dx * u + dz * v) / Math.max(0.001, d);
      best = Math.min(best, d / (1 + Math.max(0, toward)));
    }
    return best;
  }

  private openNext(): void {
    if (this.opening || this.stop.signal.aborted) return;
    const [next] = this.houses
      .filter((house) => !this.open.has(house) && !this.plain.has(house) && this.distance(house) < OPENS_AT)
      .sort((a, b) => this.approach(a) - this.approach(b));
    if (!next) return;
    if (this.open.size >= MOST_OPEN) {
      const [far] = [...this.open.keys()].filter((item) => item !== this.pinned).sort((a, b) => this.distance(b) - this.distance(a));
      if (!far || this.distance(far) < this.distance(next) + 3) return;
      this.shut(far);
    }
    this.opening = next;
    void this.build(next)
      .catch((error: unknown) => {
        if (this.stop.signal.aborted) return;
        this.plain.add(next);
        this.onError(error);
      })
      .finally(() => {
        this.opening = null;
        this.openNext();
      });
  }

  private async build(house: Visitable): Promise<void> {
    const { signal } = this.stop;
    let design = this.designs.get(house.design);
    if (!design) {
      const [mesh] = await this.builder.build(house.recipe, { interior: true, signal, bake: 'legacy' });
      if (signal.aborted || !mesh || this.distance(house) > CLOSES_AT) return;
      if (!mesh.interior || mesh.interior.rooms.length === 0) {
        // Stairs, a wall or a cart: there is nothing to go into, but the finer map lets one walk on it.
        this.plain.add(house);
        this.onChange(null);
        return;
      }
      design = { object: createHouseObject(house.recipe, [mesh]), walk: createHouseWalkMap(mesh), users: 0 };
      // Pipelines first, so that no step waits for them.
      try {
        await this.stage.prepare(design.object.object);
      } catch (error) {
        design.object.dispose();
        throw error;
      }
      if (signal.aborted || this.distance(house) > CLOSES_AT) {
        design.object.dispose();
        return;
      }
      this.designs.set(house.design, design);
    }
    design.users += 1;
    const { shut } = house;
    const shown = copyDesign(design.object.object);
    const controller = new AbortController();
    const release = () => controller.abort();
    shown.position.set(shut.x, shut.y ?? 0, shut.z);
    shown.rotation.y = shut.yaw;
    this.group.add(shown);
    house.object.visible = false;
    const [mesh] = design.object.meshes;
    const interior = mesh?.interior;
    if (!mesh || !interior) return;
    const at = { walk: design.walk, x: shut.x, y: shut.y ?? 0, z: shut.z, yaw: shut.yaw };
    const entry: OpenHouse = { house, mesh, source: { ...at, interior }, obstacle: { ...at, reach: shut.reach } };
    const placement = { entry, shown, release };
    this.open.set(house, placement);
    if (this.stage.bake && this.stage.bake !== 'legacy') {
      const pending = () => controller.abort();
      this.stage.lightJobs.add(pending);
      this.stage.display.changed();
      void this.upgrade(placement, design, controller.signal)
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            this.stage.lightStats.failures++;
            console.warn('Keeping the walkable room after a lighting failure', error);
          }
        })
        .finally(() => {
          this.stage.lightJobs.delete(pending);
          this.stage.display.changed();
        });
    }
    this.refresh();
    this.onChange(entry);
  }

  /** Keep the first floor and doorway usable while the more expensive bake runs. */
  private async upgrade(place: Placement, design: Design, signal: AbortSignal): Promise<void> {
    // Shader preparation borrows geometry even if the walker leaves before it resolves.
    design.users++;
    try {
      await this.prepareUpgrade(place, design, signal);
    } finally {
      this.releaseDesign(place.entry.house.design, design);
    }
  }

  private async prepareUpgrade(place: Placement, design: Design, signal: AbortSignal): Promise<void> {
    const { house, obstacle, source } = place.entry;
    const current = () => !signal.aborted && this.open.get(house) === place && (this.pinned === house || this.distance(house) <= CLOSES_AT);
    const bake = this.stage.bake;
    if (!design.upgraded) {
      const [mesh] = await this.builder.build(house.recipe, { interior: true, bake, signal });
      if (!current() || !mesh?.interior || bake !== this.stage.bake) return;
      design.upgraded ??= createHouseObject(house.recipe, [mesh]);
    }
    const template = design.upgraded;
    const mesh = template.meshes[0]!;
    if (!mesh.interior) return;
    const binding =
      mesh.transport &&
      bindRoom(
        this.stage,
        mesh,
        obstacle.yaw,
        nearbyCasters(house, this.houses),
        house.shell ? { seed: house.recipe.seed, x: obstacle.x, z: obstacle.z } : undefined
      );
    let own: HouseObject | undefined;
    const release = () => {
      binding?.dispose();
      own?.dispose();
    };
    try {
      if (binding)
        own = createHouseObject(house.recipe, template.meshes, {
          roomMap: binding.map,
          roomBlend: binding.blend,
          geometrySource: template
        });
      const shown = own?.object ?? copyDesign(template.object);
      shown.position.copy(place.shown.position);
      shown.rotation.copy(place.shown.rotation);
      await this.stage.prepare(shown);
      if (!current() || bake !== this.stage.bake) {
        release();
        return;
      }
      this.group.add(shown);
      place.shown.removeFromParent();
      place.shown = shown;
      const previous = place.release;
      place.release = () => {
        previous();
        release();
      };
      place.entry = { house, obstacle, mesh, source: { ...source, interior: mesh.interior } };
    } catch (error) {
      release();
      throw error;
    }
    this.stage.invalidate();
    this.onChange(place.entry, true);
  }

  private shut(house: Visitable): void {
    const found = this.open.get(house);
    if (!found) return;
    found.shown.removeFromParent();
    found.release();
    house.object.visible = true;
    this.open.delete(house);
    const design = this.designs.get(house.design);
    if (design) this.releaseDesign(house.design, design);
    this.refresh();
  }

  private releaseDesign(key: string, design: Design): void {
    if (--design.users === 0) {
      design.object.dispose();
      design.upgraded?.dispose();
      this.designs.delete(key);
    }
  }

  private refresh(): void {
    this.solid = [...this.others, ...this.houses.map((house) => this.open.get(house)?.entry.obstacle ?? house.shut)];
    this.stage.invalidate();
  }

  /** The open house and room somebody stands in. */
  public roomAt(x: number, z: number, foot: number): { readonly entry: OpenHouse; readonly room: number } | null {
    for (const entry of this.entries) {
      const [lx, lz] = intoFrame(entry.obstacle, x, z);
      const room = entry.source.interior.rooms.findIndex(
        ({ floor, bounds: [x0, z0, x1, z1] }) => Math.abs(floor + (entry.obstacle.y ?? 0) - foot) < 0.7 && lx > x0 && lx < x1 && lz > z0 && lz < z1
      );
      if (room >= 0 && floorUnder([entry.obstacle], x, z, foot + 0.2, entry.obstacle.y) >= foot - 0.5) return { entry, room };
    }
    return null;
  }
}
