import type { HouseBounds } from '../HouseMesh';
import type { HouseWalkMap } from '../walkMap';
import { HOUSE_STEP } from '../walkStep';
import type { RoomPlan } from './RoomPlan';

const CELL = 0.15;
const RADIUS = 0.27;
const MARGIN = 1.2;
/** Heights that are remembered over one spot: a cellar, a floor, a loft and a roof. */
const LAYERS = 4;
const SAME = 0.2;
/** Cells of a room that must be walked on before it counts as entered. */
const ENTERED = 24;

/** Everywhere a body gets to on foot from the street. */
export class Reach {
  private readonly x0: number;
  private readonly z0: number;
  private readonly columns: number;
  private readonly rows: number;
  private readonly feet: Float32Array;
  private readonly entered: Set<RoomPlan> = new Set();

  /** Stops as soon as every one of `rooms` was entered. */
  public constructor(private readonly walk: HouseWalkMap, { min, max }: HouseBounds, rooms: readonly RoomPlan[], margin = MARGIN) {
    this.x0 = min[0] - margin;
    this.z0 = min[2] - margin;
    this.columns = Math.ceil((max[0] + margin - this.x0) / CELL);
    this.rows = Math.ceil((max[2] + margin - this.z0) / CELL);
    this.feet = new Float32Array(this.columns * this.rows * LAYERS).fill(-1);
    this.spread(rooms);
  }

  public has(room: RoomPlan): boolean {
    return this.entered.has(room);
  }

  /** The heights a body stands at here. */
  public at(x: number, z: number): number[] {
    const column = Math.floor((x - this.x0) / CELL);
    const row = Math.floor((z - this.z0) / CELL);
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return [0];
    const first = (row * this.columns + column) * LAYERS;
    return [...this.feet.subarray(first, first + LAYERS)].filter((foot) => foot >= 0);
  }

  private spread(rooms: readonly RoomPlan[]): void {
    const { columns, rows, feet, walk } = this;
    const steps = rooms.map(() => 0);
    const queue: number[] = [];
    const enter = (cell: number, from: number): void => {
      const x = this.x0 + ((cell % columns) + 0.5) * CELL;
      const z = this.z0 + (Math.floor(cell / columns) + 0.5) * CELL;
      const level = Math.max(0, walk.floorUnder(x, z, from + HOUSE_STEP) ?? 0);
      let slot = cell * LAYERS;
      const end = slot + LAYERS;
      while (slot < end && (feet[slot] as number) >= 0 && Math.abs((feet[slot] as number) - level) > SAME) slot += 1;
      if (slot === end || (feet[slot] as number) >= 0) return;
      const [kx, kz] = walk.keepOut(x, z, level, RADIUS);
      if (Math.hypot(kx - x, kz - z) > 0.05) return;
      feet[slot] = level;
      queue.push(slot);
      rooms.forEach((room, index) => {
        if (Math.abs(level - room.floor) > 0.35 || !room.has(x, z)) return;
        steps[index] = (steps[index] as number) + 1;
        if (steps[index] as number >= Math.min(ENTERED, (room.area / (CELL * CELL)) * 0.2)) this.entered.add(room);
      });
    };
    enter(0, 0);
    for (let next = 0; next < queue.length && this.entered.size < rooms.length; next += 1) {
      const slot = queue[next] as number;
      const cell = Math.floor(slot / LAYERS);
      const level = feet[slot] as number;
      const column = cell % columns;
      if (column > 0) enter(cell - 1, level);
      if (column < columns - 1) enter(cell + 1, level);
      if (cell >= columns) enter(cell - columns, level);
      if (cell < columns * (rows - 1)) enter(cell + columns, level);
    }
  }
}
