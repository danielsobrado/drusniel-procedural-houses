import type { Land } from '../app/land';
import type { HouseBuilder } from '../library/three/index';
import { IndoorLight } from './IndoorLight';
import type { LabStage } from './LabStage';
import { OpenHouses, type OpenHouse, type Visitable } from './OpenHouses';
import { Walker } from './Walker';
import { outOfFrame, type Obstacle } from './walkGround';

/** What can be walked on a stage. */
export interface WalkPlan {
  readonly place: { x: number; z: number; yaw: number };
  readonly houses: readonly Visitable[];
  readonly others: readonly Obstacle[];
  readonly land: Land;
  /** With one house on stage the walk begins before its door. */
  readonly atDoor: boolean;
}

const BEFORE_DOOR = 5.5;

/** The place before a house's front door from which one sees it, looking in. */
function beforeDoor({ source, obstacle }: OpenHouse): { x: number; z: number; yaw: number } | null {
  const doors = source.interior.rooms.flatMap(({ openings, floor }) => openings.filter(({ kind }) => kind !== 'window').map((door) => ({ door, floor })));
  const [front] = doors.sort((a, b) => a.floor - b.floor || b.door.normal[1] - a.door.normal[1]);
  if (!front) return null;
  const { centre, normal } = front.door;
  const [x, z] = outOfFrame(obstacle, centre[0] + normal[0] * BEFORE_DOOR, centre[2] + normal[1] * BEFORE_DOOR);
  return { x, z, yaw: Math.atan2(normal[0], normal[1]) + obstacle.yaw };
}

/** One walk from beginning to end: the walker, the houses that open round them, and the light inside. */
export class Walk {
  private readonly houses: OpenHouses;
  private readonly light: IndoorLight;
  private readonly walker: Walker;
  private last = { x: 0, z: 0, foot: 0 };

  public constructor(stage: LabStage, builder: HouseBuilder, plan: WalkPlan, pad: HTMLElement, onPlain: () => void, onError: (error: unknown) => void) {
    this.houses = new OpenHouses(stage, builder, plan.houses, plan.others, (opened, upgraded) => {
      if (!opened) {
        if (plan.atDoor) onPlain();
        return;
      }
      const door = !upgraded && plan.atDoor && this.walker.fresh ? beforeDoor(opened) : null;
      if (door) this.walker.moveTo(door);
      this.light.visit(this.last.x, this.last.z, this.last.foot);
      this.light.aim();
    }, onError);
    this.light = new IndoorLight(stage, this.houses);
    const { houses, light } = this;
    const visit = (x: number, z: number, foot: number): void => {
      this.last = { x, z, foot };
      houses.visit(x, z, foot);
      light.visit(x, z, foot);
    };
    this.walker = new Walker(stage, { get obstacles() { return houses.obstacles; }, land: plan.land, visit }, plan.place, pad);
    visit(plan.place.x, plan.place.z, plan.land.at(plan.place.x, plan.place.z));
  }

  /** The sun moved. */
  public relight(): void {
    this.light.aim();
  }

  /** How many houses stand open, for tools that wait for one. */
  public get open(): readonly OpenHouse[] {
    return this.houses.entries;
  }

  /** Goes to the nearest house, so that it opens. */
  public approach(): void {
    const place = this.houses.nearest(this.last.x, this.last.z);
    if (place) this.walker.moveTo({ ...place, yaw: 0 });
  }

  public get body(): Walker {
    return this.walker;
  }

  public dispose(): void {
    this.walker.dispose();
    this.light.dispose();
    this.houses.dispose();
  }
}
