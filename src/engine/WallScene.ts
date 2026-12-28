import * as THREE from 'three/webgpu';
import { createHouseWalkMap } from '../library/collision';
import { createFootprint, type Footprint, type HouseMesh } from '../library/index';
import { createGroundContact, createWallObject, wallIdOf, wallTriangles, type GroundContact, type WallBuilder, type WallObject } from '../library/three/index';
import { distanceToPaths, pathLine, pointOnWall, terraceHeight, wallLine, wallParts, type GroundPoint, type Terrace, type Wall, type WallMesh, type WallPath } from '../library/walls/index';
import type { Land } from '../app/land';
import { seededRandom } from '../app/villageLayout';
import type { PlacedWall } from '../app/walls';
import { distanceToFeet, placesAtFeet, wearFeet, type Standing } from './feet';
import { boxOf } from './HouseScene';
import type { LabStage } from './LabStage';
import type { Obstacle } from './walkGround';

const SMALLEST_REACH = 9;
/** Metres of worn grass beside a path, where the earth fades out. */
const PATH_EDGE = 0.35;

/** Metres a second that ground rises at least, and how far its filling lies under the stones round it. */
const RISE = 0.8;
const UNDER = 0.03;
const topOf = ({ dimensions: { height } }: Terrace): number => height - UNDER;
const middleOf = ({ bounds: { min, max } }: HouseMesh): GroundPoint => ({ x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2 });

interface Entry {
  wanted: Wall;
  /** Where its foot lies and the ground at it, metres over the plain. */
  foot: number;
  ground: number;
  object: WallObject | null;
  building: boolean;
}

/** All walls of a project on the stage. Each shows the newest state that is built, so drawing never waits. */
export class WallScene {
  public readonly group = new THREE.Group();

  private readonly entries = new Map<string, Entry>();
  /** The filling of raised ground, by the wall that holds it. */
  private readonly fillings = new Map<Terrace, THREE.Mesh>();
  private readonly feet = new Map<WallMesh, { readonly footprint: Footprint; readonly contact: GroundContact }>();
  /** How many stones knocked against others just now. */
  public onKnock: (stones: number) => void = () => undefined;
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
  public show(walls: readonly PlacedWall[], terraces: readonly Terrace[] = []): void {
    this.fill(terraces);
    const wanted = new Set(walls.map(({ wall }) => wall.id));
    for (const [id, entry] of this.entries) {
      if (wanted.has(id)) continue;
      entry.object?.dispose();
      this.entries.delete(id);
      this.stage.invalidate();
    }
    for (const { wall, foot, ground } of walls) {
      const entry = this.entries.get(wall.id) ?? { wanted: wall, object: null, building: false, foot, ground };
      if (entry.foot !== foot || entry.ground !== ground) [entry.foot, entry.ground] = [foot, ground];
      this.place(entry);
      this.entries.set(wall.id, entry);
      entry.wanted = wall;
      if (!entry.building && entry.object?.wall !== wall) void this.build(entry);
    }
  }

  private place({ object, foot }: Entry): void {
    if (!object || object.object.position.y === foot) return;
    object.object.position.y = foot;
    this.stage.invalidate();
  }

  /** Raised ground is of the same earth as the plain, so paths and snow lie on it too. */
  private fill(terraces: readonly Terrace[]): void {
    const heights = new Map([...this.fillings].map(([{ id }, { position }]) => [id, position.y]));
    for (const [terrace, mesh] of this.fillings) {
      if (terraces.includes(terrace)) continue;
      mesh.geometry.dispose();
      mesh.removeFromParent();
      this.fillings.delete(terrace);
      this.stage.invalidate();
    }
    for (const terrace of terraces) {
      if (this.fillings.has(terrace)) continue;
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(wallLine(terrace).map(({ x, z }) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), this.stage.ground.mesh.material);
      mesh.name = 'raised ground';
      mesh.receiveShadow = true;
      // It rises with the stones round it.
      mesh.position.y = this.stage.still ? topOf(terrace) : heights.get(terrace.id) ?? 0.02;
      this.fillings.set(terrace, mesh);
      this.group.add(mesh);
      this.stage.tasks.add(this.rise);
      this.stage.invalidate();
    }
  }

  private readonly rise = (seconds: number): boolean => {
    let rising = false;
    for (const [terrace, { position }] of this.fillings) {
      const left = topOf(terrace) - position.y;
      if (left === 0) continue;
      const step = this.stage.still ? Math.abs(left) : Math.max(RISE, Math.abs(left) * 6) * seconds;
      position.y = Math.abs(left) <= step ? topOf(terrace) : position.y + Math.sign(left) * step;
      rising = true;
    }
    if (rising) this.stage.invalidate();
    else this.stage.tasks.delete(this.rise);
    return rising;
  };

  /** Resolves when everything that was asked for stands. */
  public async ready(): Promise<void> {
    while ([...this.entries.values()].some(({ building }) => building)) await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  /** The wall under a point of the canvas, in -1..1. */
  public pick(pointer: THREE.Vector2): { readonly id: string; readonly point: THREE.Vector3; readonly distance: number } | null {
    this.caster.setFromCamera(pointer, this.stage.camera);
    const [hit] = this.caster.intersectObject(this.group, true);
    // A step belongs to its terrace.
    const id = hit && wallIdOf(hit.object)?.replace(/^(terrace-\d+)-.*$/u, '$1');
    return hit && id !== undefined ? { id, point: hit.point, distance: hit.distance } : null;
  }

  /** The walls, and a clearing round them. */
  public box(house: HouseMesh | null): THREE.Box3 {
    const box = house ? boxOf(house) : new THREE.Box3(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 2, 4));
    if (house) box.max.y += terraceHeight([...this.fillings.keys()], middleOf(house));
    for (const { object, foot } of this.entries.values()) if (object) box.union(boxOf({ bounds: object.mesh.bounds } as HouseMesh).translate(new THREE.Vector3(0, foot, 0)));
    return box;
  }

  /** Lets the ground, the grass, the figure and the shadows fit. */
  public settle(house: HouseMesh | null, houseFeet: readonly Standing[], paths: readonly WallPath[], land: Land): void {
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
    stage.grass.plant(Math.max(34, reach + 14), 1, (x, z) => away(x, z) < 0.12 || beside(x, z) < 0, placesAtFeet(feet, 5000, seededRandom(4)), land);
    if (house) stage.figure.position.set(house.bounds.max[0] + 0.8, 0, house.bounds.max[2] + 0.4);
    else stage.figure.position.set(1.4, 0, 3.4);
    stage.figure.position.y = land.at(stage.figure.position.x, stage.figure.position.z);
    stage.figure.rotation.y = 0.35;
    stage.coverWithShadow(new THREE.Vector3(centre.x, size.y / 3, centre.z), Math.max(SMALLEST_REACH, Math.hypot(size.x, size.z) / 2 + size.y * 0.5));
    stage.invalidate();
  }

  /** Lays the shade and the earth at the foot of every wall that changed. */
  private joinGround(): void {
    const held = new Set([...this.fillings.keys()].map(({ id }) => id));
    const grounds = new Map([...this.entries.values()].flatMap(({ object, ground }) => (object ? [[object.mesh, { y: ground, raised: held.has(object.wall.id) }] as const] : [])));
    const meshes = new Set(grounds.keys());
    for (const [mesh, { contact }] of this.feet) {
      if (meshes.has(mesh)) continue;
      contact.dispose();
      this.feet.delete(mesh);
    }
    for (const mesh of meshes) {
      const laid = this.feet.get(mesh);
      if (laid) {
        laid.contact.mesh.position.y = grounds.get(mesh)!.y;
        continue;
      }
      const footprint = createFootprint({ ...wallParts(mesh), bounds: mesh.bounds }, { rooms: !grounds.get(mesh)!.raised });
      const contact = createGroundContact(footprint);
      contact.mesh.position.y = grounds.get(mesh)!.y;
      this.feet.set(mesh, { footprint, contact });
      this.group.add(contact.mesh);
    }
  }

  public obstacles(): Obstacle[] {
    return [...this.entries.values()].flatMap(({ object, foot }) => {
      if (!object) return [];
      const { mesh } = object;
      const { min, max } = mesh.bounds;
      return [{
        walk: createHouseWalkMap({ ...wallParts(mesh), bounds: mesh.bounds }), x: 0, y: foot, z: 0, yaw: 0,
        reach: Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[2], max[2]))
      }];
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
    if (entry.object) entry.object.update(wall, mesh);
    else {
      entry.object = createWallObject(wall, mesh, { moving: !this.stage.still });
      this.group.add(entry.object.object);
      this.place(entry);
    }
    this.stage.tasks.add(this.move);
    this.stage.invalidate();
  }

  private readonly move = (seconds: number): boolean => {
    let stones = 0;
    let moving = false;
    for (const object of this.objects) {
      // Where nothing is to move, everything is there at once.
      const step = object.advance(this.stage.still ? 1e3 : seconds);
      stones += step.knocks;
      moving ||= step.moving;
    }
    this.stage.invalidate();
    if (stones > 0 && this.group.visible && !this.stage.still) this.onKnock(stones);
    if (!moving) this.stage.tasks.delete(this.move);
    return moving;
  };
}
