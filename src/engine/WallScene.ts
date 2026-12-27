import * as THREE from 'three/webgpu';
import { createHouseWalkMap } from '../library/collision';
import { createFootprint, type Footprint, type HouseMesh } from '../library/index';
import { createGroundContact, createWallObject, wallIdOf, wallTriangles, type GroundContact, type WallBuilder, type WallObject } from '../library/three/index';
import { distanceToPaths, pathLine, pointOnWall, wallLine, wallParts, type GroundPoint, type Wall, type WallMesh, type WallPath } from '../library/walls/index';
import { seededRandom } from '../app/villageLayout';
import { distanceToFeet, placesAtFeet, wearFeet, type Standing } from './feet';
import { boxOf } from './HouseScene';
import type { LabStage } from './LabStage';
import type { Obstacle } from './walkGround';

const RISE_SECONDS = 0.28;
const SMALLEST_REACH = 9;
/** Metres of worn grass beside a path, where the earth fades out. */
const PATH_EDGE = 0.35;

interface Entry {
  wanted: Wall;
  object: WallObject | null;
  building: boolean;
}

/** All walls of a project on the stage. Each shows the newest state that is built, so drawing never waits. */
export class WallScene {
  public readonly group = new THREE.Group();

  private readonly entries = new Map<string, Entry>();
  private readonly feet = new Map<WallMesh, { readonly footprint: Footprint; readonly contact: GroundContact }>();
  private readonly rising = new Map<THREE.Object3D, number>();
  private readonly caster = new THREE.Raycaster();
  private waiting: (() => void)[] = [];

  public constructor(private readonly stage: LabStage, private readonly builder: WallBuilder, private readonly onError: (error: unknown) => void) {
    stage.scene.add(this.group);
    this.group.visible = false;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public get triangles(): number {
    return [...this.entries.values()].reduce((sum, { object }) => sum + (object ? wallTriangles(object) : 0), 0);
  }

  public get overBudget(): boolean {
    return this.objects.some(({ mesh }) => mesh.stats.overBudget);
  }

  public get objects(): WallObject[] {
    return [...this.entries.values()].flatMap(({ object }) => object ?? []);
  }

  /** Asks for these walls. What did not change costs nothing. */
  public show(walls: readonly Wall[]): void {
    const wanted = new Set(walls.map(({ id }) => id));
    for (const [id, entry] of this.entries) {
      if (wanted.has(id)) continue;
      entry.object?.dispose();
      this.entries.delete(id);
      this.stage.invalidate();
    }
    for (const wall of walls) {
      const entry = this.entries.get(wall.id) ?? { wanted: wall, object: null, building: false };
      this.entries.set(wall.id, entry);
      entry.wanted = wall;
      if (!entry.building && entry.object?.wall !== wall) void this.build(entry);
    }
  }

  /** Resolves when everything that was asked for stands. */
  public async ready(): Promise<void> {
    while ([...this.entries.values()].some(({ building }) => building)) await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  /** The wall under a point of the canvas, in -1..1. */
  public pick(pointer: THREE.Vector2): { readonly id: string; readonly point: THREE.Vector3; readonly distance: number } | null {
    this.caster.setFromCamera(pointer, this.stage.camera);
    const [hit] = this.caster.intersectObject(this.group, true);
    const id = hit && wallIdOf(hit.object);
    return hit && id !== undefined ? { id, point: hit.point, distance: hit.distance } : null;
  }

  /** The walls, and a clearing round them. */
  public box(house: HouseMesh | null): THREE.Box3 {
    const box = house ? boxOf(house) : new THREE.Box3(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 2, 4));
    for (const { mesh } of this.objects) box.union(boxOf({ bounds: mesh.bounds } as HouseMesh));
    return box;
  }

  /** Lets the ground, the grass, the figure and the shadows fit. */
  public settle(house: HouseMesh | null, houseFeet: readonly Standing[], paths: readonly WallPath[]): void {
    const { stage } = this;
    const walls = this.objects.map(({ wall }) => wall);
    const box = this.box(house);
    this.joinGround();
    const feet = [...houseFeet, ...[...this.feet.values()].map(({ footprint }) => ({ footprint, x: 0, z: 0, yaw: 0 }))];
    const away = distanceToFeet(feet);
    const beside = distanceToPaths(paths);
    // People have trodden a way to every gate, unless a path already leads there.
    const gates = walls.flatMap((wall) => wall.features.filter(({ sill }) => sill < 0.3).map((opening) => ({ opening, place: pointOnWall(wall, opening) })))
      .filter(({ place }) => beside(place.x, place.z) > 0);
    stage.ground.paint((context) => {
      context.filter = 'blur(2px)';
      wearFeet(context, feet, 0.42);
      const door: GroundPoint = house ? { x: (house.bounds.min[0] + house.bounds.max[0]) / 2, z: house.bounds.max[2] + 0.6 } : { x: 0, z: 0 };
      for (const { opening, place: { x, z, normalX: outX, normalZ: outZ } } of gates) {
        const out = Math.sign((x - door.x) * outX + (z - door.z) * outZ) || 1;
        context.lineWidth = Math.min(1.7, opening.width * 0.8);
        context.beginPath();
        context.moveTo(x + outX * out * 5, z + outZ * out * 5);
        context.lineTo(x - outX * out * 1.2, z - outZ * out * 1.2);
        if (house && Math.hypot(x - door.x, z - door.z) < 26 && z > house.bounds.max[2]) context.quadraticCurveTo(door.x, door.z + 3, door.x, door.z);
        context.stroke();
      }
      context.filter = 'blur(1px)';
      for (const path of paths) {
        context.lineWidth = path.width + PATH_EDGE;
        context.beginPath();
        for (const { x, z } of wallLine(pathLine(path))) context.lineTo(x, z);
        // Twice: a narrow line loses half its strength to the soft edge.
        context.stroke();
        context.stroke();
      }
      context.filter = 'none';
    });
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const reach = Math.max(SMALLEST_REACH, Math.hypot(size.x, size.z) / 2 + Math.max(Math.abs(centre.x), Math.abs(centre.z)));
    stage.grass.plant(Math.max(34, reach + 14), 1, (x, z) => away(x, z) < 0.12 || beside(x, z) < 0, placesAtFeet(feet, 5000, seededRandom(4)));
    if (house) stage.figure.position.set(house.bounds.max[0] + 0.8, 0, house.bounds.max[2] + 0.4);
    else stage.figure.position.set(1.4, 0, 3.4);
    stage.figure.rotation.y = 0.35;
    stage.coverWithShadow(new THREE.Vector3(centre.x, size.y / 3, centre.z), Math.max(SMALLEST_REACH, Math.hypot(size.x, size.z) / 2 + size.y * 0.5));
    stage.invalidate();
  }

  /** Lays the shade and the earth at the foot of every wall that changed. */
  private joinGround(): void {
    const meshes = new Set(this.objects.map(({ mesh }) => mesh));
    for (const [mesh, { contact }] of this.feet) {
      if (meshes.has(mesh)) continue;
      contact.dispose();
      this.feet.delete(mesh);
    }
    for (const mesh of meshes) {
      if (this.feet.has(mesh)) continue;
      const footprint = createFootprint({ ...wallParts(mesh), bounds: mesh.bounds });
      const contact = createGroundContact(footprint);
      this.feet.set(mesh, { footprint, contact });
      this.group.add(contact.mesh);
    }
  }

  public obstacles(): Obstacle[] {
    return this.objects.map(({ mesh }) => {
      const { min, max } = mesh.bounds;
      return {
        walk: createHouseWalkMap({ ...wallParts(mesh), bounds: mesh.bounds }), x: 0, z: 0, yaw: 0,
        reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[2], max[2]))
      };
    });
  }

  private async build(entry: Entry): Promise<void> {
    entry.building = true;
    try {
      while (this.entries.get(entry.wanted.id) === entry && entry.object?.wall !== entry.wanted) {
        const wall = entry.wanted;
        const mesh = await this.builder.build(wall, entry.object ? { known: entry.object.known() } : {});
        if (this.entries.get(wall.id) !== entry) return;
        this.present(entry, wall, mesh);
      }
    } catch (error) {
      this.onError(error);
    } finally {
      entry.building = false;
      for (const resolve of this.waiting.splice(0)) resolve();
    }
  }

  private present(entry: Entry, wall: Wall, mesh: WallMesh): void {
    let fresh: readonly THREE.Object3D[];
    if (entry.object) fresh = entry.object.update(wall, mesh);
    else {
      entry.object = createWallObject(wall, mesh);
      this.group.add(entry.object.object);
      fresh = entry.object.object.children;
    }
    // New stretches come up out of the ground.
    for (const piece of fresh) this.rising.set(piece, 0);
    if (fresh.length > 0) this.stage.tasks.add(this.rise);
    this.stage.invalidate();
  }

  private readonly rise = (seconds: number): boolean => {
    for (const [piece, age] of this.rising) {
      const share = Math.min(1, age + seconds / RISE_SECONDS);
      // A little too far, then back.
      const back = 1 - share;
      piece.scale.y = Math.max(0.01, 1 - back * back * (2.7 * back - 1.7));
      if (share >= 1 || !piece.parent) {
        piece.scale.y = 1;
        this.rising.delete(piece);
      } else this.rising.set(piece, share);
    }
    this.stage.invalidate();
    if (this.rising.size > 0) return true;
    this.stage.tasks.delete(this.rise);
    return false;
  };
}
