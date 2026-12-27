import { createHouseWallSegments } from '../collision';
import type { OpenPart } from '../meshPieces';
import type { HouseWalkMap } from '../walkMap';
import type { HouseBounds } from '../HouseMesh';
import type { HouseOpening, HouseRoomOpening } from './HouseInterior';

/** Metres across one cell of a room's plan. */
export const ROOM_CELL = 0.1;
const BODY_HEIGHTS = [0.5, 1, 1.45];
const LEAST_AREA = 1.6;
const NO_CEILING = 3.4;
const DOORSTEP = 0.45;
/** A lower hole is an oven's mouth or a hen's door. */
const WAY_IN = 0.85;

/** The free floor of one room, as a grid of cells. */
export class RoomPlan {
  private spot: readonly [number, number] | null = null;
  private box: [number, number, number, number] | null = null;

  public constructor(
    public readonly floor: number,
    public readonly ceiling: number,
    public readonly x0: number,
    public readonly z0: number,
    public readonly columns: number,
    public readonly rows: number,
    public readonly cells: Uint8Array,
    public readonly count: number,
    public readonly openings: readonly HouseRoomOpening[]
  ) {}

  public has(x: number, z: number): boolean {
    const column = Math.floor((x - this.x0) / ROOM_CELL);
    const row = Math.floor((z - this.z0) / ROOM_CELL);
    return column >= 0 && row >= 0 && column < this.columns && row < this.rows && this.cells[row * this.columns + column] === 1;
  }

  /** The place with the most room round it. Whoever got there got in. */
  public get middle(): readonly [number, number] {
    return (this.spot ??= middleOf(this));
  }

  public get area(): number {
    return this.count * ROOM_CELL * ROOM_CELL;
  }

  /** Each stretch of free floor in one row, with its ends in metres. */
  public eachRun(visit: (row: number, from: number, to: number) => void): void {
    for (let row = 0; row < this.rows; row += 1) {
      let start = -1;
      for (let column = 0; column <= this.columns; column += 1) {
        const free = column < this.columns && this.cells[row * this.columns + column] === 1;
        if (free && start < 0) start = column;
        if (!free && start >= 0) {
          visit(row, this.x0 + start * ROOM_CELL, this.x0 + column * ROOM_CELL);
          start = -1;
        }
      }
    }
  }

  public get bounds(): [number, number, number, number] {
    return (this.box ??= this.measure());
  }

  private measure(): [number, number, number, number] {
    let [low, high, left, right] = [Infinity, -Infinity, Infinity, -Infinity];
    this.eachRun((row, from, to) => {
      low = Math.min(low, this.z0 + row * ROOM_CELL);
      high = Math.max(high, this.z0 + (row + 1) * ROOM_CELL);
      left = Math.min(left, from);
      right = Math.max(right, to);
    });
    return [left, low, right, high];
  }
}

/** The free cell farthest from any wall, roughly. */
function middleOf(room: RoomPlan): [number, number] {
  const [x0, z0, x1, z1] = room.bounds;
  let best: [number, number] = [(x0 + x1) / 2, (z0 + z1) / 2];
  let most = -Infinity;
  for (let x = x0 + 0.2; x < x1; x += 0.25) {
    for (let z = z0 + 0.2; z < z1; z += 0.25) {
      if (!room.has(x, z)) continue;
      let clear = 0.2;
      while (clear < 3 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => room.has(x + Math.cos(k * 0.7854) * clear, z + Math.sin(k * 0.7854) * clear))) clear += 0.2;
      const score = clear - Math.hypot(x - (x0 + x1) / 2, z - (z0 + z1) / 2) * 0.05;
      if (score > most) {
        most = score;
        best = [x, z];
      }
    }
  }
  return best;
}

/** The spot just inside an opening. */
export function insideOf({ centre, normal, depth }: HouseOpening, by = 0.35): [number, number] {
  const back = depth / 2 + by;
  return [centre[0] - normal[0] * back, centre[2] - normal[1] * back];
}

interface Grid {
  readonly x0: number;
  readonly z0: number;
  readonly columns: number;
  readonly rows: number;
}

/** What stands in the way at body height over one floor: 1 where something does. */
function wallsOver(parts: readonly OpenPart[], openings: readonly HouseOpening[], floor: number, { x0, z0, columns, rows }: Grid): Uint8Array {
  const cells = new Uint8Array(columns * rows);
  const line = (ax: number, az: number, bx: number, bz: number): void => {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (ROOM_CELL / 2)) + 1;
    for (let i = 0; i <= steps; i += 1) {
      const column = Math.floor((ax + ((bx - ax) * i) / steps - x0) / ROOM_CELL);
      const row = Math.floor((az + ((bz - az) * i) / steps - z0) / ROOM_CELL);
      if (column >= 0 && row >= 0 && column < columns && row < rows) cells[row * columns + column] = 1;
    }
  };
  const segments = createHouseWallSegments({ parts: parts as never }, BODY_HEIGHTS.map((height) => floor + height));
  for (let i = 0; i < segments.length; i += 4) line(segments[i] as number, segments[i + 1] as number, segments[i + 2] as number, segments[i + 3] as number);
  // An open door parts two rooms, or a room from the street.
  for (const { centre, normal, width, height } of openings) {
    if (centre[1] > floor + 1.45 || centre[1] + height < floor + 0.5) continue;
    const half = width / 2 + 0.3;
    line(centre[0] - normal[1] * half, centre[2] + normal[0] * half, centre[0] + normal[1] * half, centre[2] - normal[0] * half);
  }
  return cells;
}

/** Marks the free cells joined to one. Null when they reach the edge: that is outdoors. */
function flood(walls: Uint8Array, { columns, rows }: Grid, start: number): { cells: Uint8Array; count: number } | null {
  const cells = new Uint8Array(walls.length);
  const stack = [start];
  cells[start] = 1;
  let count = 0;
  while (stack.length > 0) {
    const cell = stack.pop() as number;
    count += 1;
    const [column, row] = [cell % columns, Math.floor(cell / columns)];
    if (column === 0 || row === 0 || column === columns - 1 || row === rows - 1) return null;
    for (const next of [cell - 1, cell + 1, cell - columns, cell + columns]) {
      if (cells[next] === 1 || walls[next] === 1) continue;
      cells[next] = 1;
      stack.push(next);
    }
  }
  return { cells, count };
}

/** Finds the rooms behind a house's doors by looking at what was really built, whatever its shape. */
export function findRooms(parts: readonly OpenPart[], bounds: HouseBounds, walk: HouseWalkMap, openings: readonly HouseOpening[]): RoomPlan[] {
  const grid: Grid = {
    x0: bounds.min[0] - 0.4,
    z0: bounds.min[2] - 0.4,
    columns: Math.ceil((bounds.max[0] - bounds.min[0] + 0.8) / ROOM_CELL),
    rows: Math.ceil((bounds.max[2] - bounds.min[2] + 0.8) / ROOM_CELL)
  };
  const wallsAt = new Map<number, Uint8Array>();
  const rooms: RoomPlan[] = [];
  const outdoors: { readonly floor: number; readonly cell: number }[] = [];
  for (const door of openings) {
    if (door.kind === 'window' || door.height < WAY_IN) continue;
    let [x, z] = insideOf(door);
    const floor = Math.max(0, walk.floorUnder(x, z, door.centre[1] + DOORSTEP) ?? 0);
    if (rooms.some((room) => Math.abs(room.floor - floor) < 0.55 && room.has(x, z))) continue;
    const level = Math.round(floor * 20);
    let walls = wallsAt.get(level);
    if (!walls) wallsAt.set(level, walls = wallsOver(parts, openings, floor, grid));
    const cellAt = (): number => Math.floor((z - grid.z0) / ROOM_CELL) * grid.columns + Math.floor((x - grid.x0) / ROOM_CELL);
    let start = cellAt();
    // A door post may stand a little into the room.
    for (const by of [0.5, 0.7]) {
      if (walls[start] === 0) break;
      [x, z] = insideOf(door, by);
      start = cellAt();
    }
    if (rooms.some((room) => Math.abs(room.floor - floor) < 0.55 && room.has(x, z))) continue;
    if (walls[start] !== 0 || outdoors.some((spot) => spot.floor === level && spot.cell === start)) continue;
    const found = flood(walls, grid, start);
    if (!found) {
      outdoors.push({ floor: level, cell: start });
      continue;
    }
    if (found.count * ROOM_CELL * ROOM_CELL < LEAST_AREA) continue;
    const ceiling = roomCeiling(walk, found.cells, grid, floor);
    const plan = (list: readonly HouseRoomOpening[]): RoomPlan => new RoomPlan(floor, ceiling, grid.x0, grid.z0, grid.columns, grid.rows, found.cells, found.count, list);
    rooms.push(plan(openingsOf(plan([]), openings)));
  }
  return rooms;
}

/** Most of the room lies under it. Beams and slopes make single spots lower. */
function roomCeiling(walk: HouseWalkMap, cells: Uint8Array, { x0, z0, columns }: Grid, floor: number): number {
  const heights: number[] = [];
  for (let cell = 0; cell < cells.length; cell += 1) {
    if (cells[cell] !== 1 || (cell % columns) % 5 !== 0 || Math.floor(cell / columns) % 5 !== 0) continue;
    const over = walk.ceilingOver(x0 + ((cell % columns) + 0.5) * ROOM_CELL, z0 + (Math.floor(cell / columns) + 0.5) * ROOM_CELL, floor + 1.7);
    heights.push(over ?? floor + NO_CEILING);
  }
  heights.sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] ?? floor + NO_CEILING;
}

function openingsOf(room: RoomPlan, openings: readonly HouseOpening[]): HouseRoomOpening[] {
  return openings.flatMap((opening) => {
    const [, bottom] = opening.centre;
    if (bottom + opening.height < room.floor + 0.3 || bottom > room.ceiling - 0.2) return [];
    // From outside in: the wall may be thicker than the opening says.
    const step = [0.15, 0.3, 0.5].find((by) => room.has(...insideOf(opening, by)));
    if (step === undefined) return [];
    const [x, z] = insideOf(opening, step);
    let reach = step + opening.depth / 2;
    while (reach < 30 && room.has(x - opening.normal[0] * (reach - step), z - opening.normal[1] * (reach - step))) reach += ROOM_CELL;
    return [{ ...opening, reach }];
  });
}
