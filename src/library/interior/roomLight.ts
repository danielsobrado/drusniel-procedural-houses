import type { LightIndex } from './lightIndex';
import type { OpenPart } from '../meshPieces';
import { CutPart, type Place } from './CutPart';
import type { RoomLight } from './furnishRoom';
import { Passage, splitWhere } from './Passage';
import type { RoomPlan } from './RoomPlan';

export interface LitRoom {
  readonly plan: RoomPlan;
  readonly lights: readonly RoomLight[];
  /** The underside of what covers a place of the room, or null in the open. */
  readonly cover?: (x: number, z: number) => number | null;
  /** How high the room reaches: to the ridge, when there is no ceiling under it. */
  readonly top?: number;
}

/** Vertices this close, in metres, that face the same way share their light. */
const PLACE = 0.22;
/** What floor and walls throw back into every corner, as a share of what comes in. */
const BOUNCE = 0.085;
const DARKEST = 0.01;
/** A ceiling sees the ground through a window, not the sky. */
const CEILING = 0.34;
/** A steep roof is lit from all sides, by the walls under it. */
const RAFTERS = 0.8;
const FIRE = 0.9;
/** How far off a face the light is looked up, to tell the room's side of a wall from the street's. */
const OFF = 0.13;
const SEEN = 0.03;
const BEFORE_WALL = [0.3, 0.55, 0.8];
const ASIDE = [0, 0.3, -0.3];
/** Metres past a room's edge, over its wall, at which its share of a roof ends and that of the eaves begins. */
const ON_WALL = 0.16;
/** Metres over a floor under which nothing is a roof. */
const UPRIGHT = 1.7;
/** The longest edge, in metres, of a piece in a room. */
const LARGEST = 1;

type Triangle = readonly [number, number, number];

export interface LitParts {
  readonly parts: readonly OpenPart[];
  /** For each part two bytes a vertex: the sky it sees through doors and windows (255 outdoors), and its firelight (255 is flame). */
  readonly light: readonly Uint8Array[];
}

/**
 * Bakes what a room's own light does to every vertex. No light source is needed when it is drawn. A wall is often two large
 * triangles that go on behind the next wall and up to the roof, so those are cut small first, and each piece is judged by its
 * middle: what lies in a room shares no vertex with what lies outside.
 */
export function bakeRoomLight(parts: readonly OpenPart[], rooms: readonly LitRoom[], flames: readonly boolean[] = [], index?: LightIndex, transport = false): LitParts {
  const baker = new RoomLightBaker(rooms, index, transport);
  const lit = parts.map((part, index) => baker.bake(part, index === parts.length - 1 && part.slot === 'room' ? flames : []));
  return { parts: lit.map(({ part }) => part), light: lit.map(({ light }) => light) };
}

class RoomLightBaker {
  private readonly known = new Map<string, number>();
  private readonly spread: readonly number[];
  private readonly passages: readonly Passage[];
  /** Heights at which one storey's walls end and the next one's begin. */
  private readonly floors: readonly number[];

  public constructor(private readonly rooms: readonly LitRoom[], private index?: LightIndex, private transport = false) {
    const lowest = Math.min(...rooms.map(({ plan }) => plan.floor));
    this.floors = [...new Set(rooms.map(({ plan }) => plan.floor))].filter((floor) => floor > lowest + UPRIGHT).map((floor) => floor - 0.04);
    this.passages = Passage.of(rooms.map(({ plan }) => plan));
    this.spread = rooms.map(({ plan }) => {
      const open = plan.openings.reduce((sum, { width, height, centre, normal, depth }) => {
        if (!index) return sum + width*height;
        const clear = aperturePoints.filter(([s,t]) => {
          const x = centre[0]-normal[1]*width*s, y=centre[1]+height*t, z=centre[2]+normal[0]*width*s;
          const reach = depth/2 + OFF;
          return !index.blocked([x-normal[0]*reach,y,z-normal[1]*reach],[x+normal[0]*reach,y,z+normal[1]*reach]);
        }).length;
        return sum + width*height*clear/aperturePoints.length;
      },0);
      return DARKEST + (BOUNCE * open) / (open + plan.area * 0.35 + 1e-3);
    });
  }

  public bake(part: OpenPart, flames: readonly boolean[]): { part: OpenPart; light: Uint8Array } {
    const pieces = new CutPart(part);
    const owners = this.transport ? new Map<number, number>() : undefined;
    const light = new Map<number, number>();
    const indices: number[] = [];
    const inside = new Map<string, number>();
    const visit = (triangle: Triangle): void => {
      if (this.near(pieces, triangle)) {
        const halves = pieces.cut(triangle, LARGEST);
        if (halves) {
          halves.forEach(visit);
          return;
        }
        const parted = this.betweenStoreys(pieces, triangle) ?? this.overWall(pieces, triangle);
        if (parted) {
          parted.forEach(visit);
          return;
        }
        const middle = middleOf(pieces, triangle);
        const passage = this.passageAt(pieces, triangle, middle);
        const sides = passage?.split(pieces, triangle);
        if (sides) {
          sides.forEach(visit);
          return;
        }
        const room = passage ? (passage.before(middle) > 0 ? -1 : passage.room) : this.roomOf(pieces, triangle, middle);
        if (room >= 0) {
          for (const vertex of triangle) {
            const key = `${vertex}|${room}`;
            let own = inside.get(key);
            if (own === undefined) {
              own = pieces.copy(vertex);
              inside.set(key, own);
              const packed = this.lightOf(room, pieces.at(vertex), pieces.facing(vertex));
              owners?.set(own,room+1);
              light.set(own, flames[vertex] ? packed | 255 : packed);
            }
            indices.push(own);
          }
          return;
        }
      }
      indices.push(...triangle);
    };
    for (let i = 0; i < part.indices.length; i += 3) visit([part.indices[i] as number, part.indices[i + 1] as number, part.indices[i + 2] as number]);
    return pieces.finish(indices, light, owners);
  }

  /** A wall that passes a floor is parted there, under the boards: above it another room's light falls on it. */
  private betweenStoreys(pieces: CutPart, triangle: Triangle): readonly Triangle[] | null {
    if (Math.abs(pieces.facing(triangle[0])[1]) > 0.5) return null;
    for (const height of this.floors) {
      const halves = splitWhere(pieces, triangle, ([, y]) => y - height);
      if (halves) return halves;
    }
    return null;
  }

  /** A roof goes on from a room to the eaves: its pieces are parted over the wall, where nobody sees the seam. */
  private overWall(pieces: CutPart, triangle: Triangle): readonly Triangle[] | null {
    if (pieces.facing(triangle[0])[1] > -0.2) return null;
    const [low] = pieces.span(triangle);
    for (const { plan, top = plan.ceiling } of this.rooms) {
      if (top <= plan.ceiling || low[1] < plan.floor + UPRIGHT) continue;
      const [x0, z0, x1, z1] = plan.bounds;
      const edges: ((place: Place) => number)[] = [([x]) => x - x0 + ON_WALL, ([x]) => x1 + ON_WALL - x, ([, , z]) => z - z0 + ON_WALL, ([, , z]) => z1 + ON_WALL - z];
      for (const edge of edges) {
        const halves = splitWhere(pieces, triangle, edge);
        if (halves) return halves;
      }
    }
    return null;
  }

  /** The way out that a piece of wall frames. A door reaches into no other storey. */
  private passageAt(pieces: CutPart, triangle: Triangle, middle: Place): Passage | undefined {
    return this.passages.find((one) => {
      if (!one.holds(middle)) return false;
      const other = one.past(middle) ? this.roomOf(pieces, triangle, middle) : -1;
      return other < 0 || other === one.room;
    });
  }

  /** Whether any of a triangle may lie in a room. */
  private near(pieces: CutPart, triangle: Triangle): boolean {
    const [low, high] = pieces.span(triangle);
    return this.rooms.some(({ plan, top = plan.ceiling }) => {
      const [x0, z0, x1, z1] = plan.bounds;
      return low[0] < x1 + 0.3 && high[0] > x0 - 0.3 && low[2] < z1 + 0.3 && high[2] > z0 - 0.3 && low[1] < top + 0.06 && high[1] > plan.floor - 0.08;
    });
  }

  private roomOf(pieces: CutPart, triangle: Triangle, [x, y, z]: Place): number {
    const [a, b, c] = triangle.map((vertex) => pieces.at(vertex)) as [Place, Place, Place];
    const [nx, ny, nz] = pieces.facing(triangle[0]);
    const [px, pz] = [x + nx * OFF, z + nz * OFF];
    // A piece of wall may reach under the floor or past the ceiling: what is seen of it counts.
    const [low, high] = Math.abs(ny) < 0.5 ? [Math.min(a[1], b[1], c[1]) + SEEN, Math.max(a[1], b[1], c[1]) - SEEN] : [y, y];
    const lies = ({ plan, cover, top = plan.ceiling }: LitRoom): boolean => {
      const [x0, z0, x1, z1] = plan.bounds;
      // The outer side of the roof, where its slope comes down below the ridge of the room.
      if (ny > 0.2 && y > plan.floor + UPRIGHT && y > (cover?.(x, z) ?? Infinity) + 0.01) return false;
      // The underside of the roof goes on over the walls it lies on.
      if (ny < -0.2 && top > plan.ceiling && y > plan.floor + UPRIGHT && y < top + 0.35 && Math.min(x - x0, x1 - x, z - z0, z1 - z) > -ON_WALL && floorBefore(plan, x, z, 0, 0)) return true;
      // The top of a footing that shows between the boards and a wall that leans out.
      if (ny > 0.6 && Math.abs(y - plan.floor) < 0.12 && Math.min(x - x0, x1 - x, z - z0, z1 - z) > -0.3 && floorBefore(plan, x, z, 0, 0, [0.35, 0.6, 0.85])) return true;
      if (px < x0 - 0.15 || px > x1 + 0.15 || pz < z0 - 0.15 || pz > z1 + 0.15 || Math.max(y, high) < plan.floor - 0.08 || Math.min(y, low) > top + 0.06) return false;
      return plan.has(px, pz) || plan.has(x + nx * 0.28, z + nz * 0.28)
        // A wall behind a hearth, a barrel or in a corner has no free floor right before it.
        || Math.abs(ny) < 0.5 && BEFORE_WALL.some((far) => ASIDE.some((side) => plan.has(x + nx * far - nz * side, z + nz * far + nx * side)))
        // Floors, ceilings and what stands on them: anything beside free floor.
        || Math.abs(ny) > 0.6 && [-0.15, 0.15].some((d) => plan.has(px + d, pz) || plan.has(px, pz + d))
        // The last strip of floor, where a chest or the wall's own foot leaves no room to stand.
        || Math.abs(ny) > 0.6 && Math.min(px - x0, x1 - px, pz - z0, z1 - pz) > -0.22 && [0.3, 0.5, -0.3, -0.5].some((d) => plan.has(px + d, pz) || plan.has(px, pz + d))
        || Math.min(px - x0, x1 - px, pz - z0, z1 - pz) > 0.25 && nearFloor(plan, px, pz)
        // The side of a stone that sticks out into a corner.
        || Math.min(x - x0, x1 - x, z - z0, z1 - z) > -0.2 && floorBefore(plan, x, z, nx, nz);
    };
    // A piece of wall that passes a floor is lit in the storey where most of it is seen.
    const seen = ({ plan, top = plan.ceiling }: LitRoom): number => Math.min(high, top) - Math.max(low, plan.floor);
    return this.rooms.reduce((best, room, index) => (lies(room) && (best < 0 || seen(room) > seen(this.rooms[best] as LitRoom) + 1e-3) ? index : best), -1);
  }

  private lightOf(room: number, [x, y, z]: Place, [nx, ny, nz]: Place): number {
    const axis = Math.abs(nx) > Math.abs(ny) && Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 0 : 1) : Math.abs(ny) > Math.abs(nz) ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const key = this.index ? [room,Math.round(x*20),Math.round(y*20),Math.round(z*20),axis].join('|') : `${room}|${Math.round(x / PLACE)}|${Math.round(y / PLACE)}|${Math.round(z / PLACE)}|${axis}`;
    let packed = this.known.get(key);
    if (packed === undefined) {
      packed = lightAt(this.rooms[room] as LitRoom, this.spread[room] as number, x, y, z, nx, ny, nz, this.index);
      this.known.set(key, packed);
    }
    return packed;
  }
}

function middleOf(pieces: CutPart, triangle: Triangle): Place {
  const [a, b, c] = triangle.map((vertex) => pieces.at(vertex)) as [Place, Place, Place];
  return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
}

/** Whether there is floor somewhere before a face, or beside it, but not behind it. */
function floorBefore(plan: RoomPlan, x: number, z: number, nx: number, nz: number, far: readonly number[] = [0.35, 0.6]): boolean {
  for (let turn = 0; turn < 8; turn += 1) {
    const [dx, dz] = [Math.cos((turn * Math.PI) / 4), Math.sin((turn * Math.PI) / 4)];
    if (dx * nx + dz * nz > -0.15 && far.some((away) => plan.has(x + dx * away, z + dz * away))) return true;
  }
  return false;
}

/** Furniture covers the floor it stands on, which is no longer free, but it stands in the room all the same. */
function nearFloor(plan: RoomPlan, x: number, z: number): boolean {
  return [0.35, 0.7].some((d) => plan.has(x + d, z) || plan.has(x - d, z) || plan.has(x, z + d) || plan.has(x, z - d));
}

const aperturePoints=[[0,0.5],[-0.35,0.15],[0.35,0.15],[-0.35,0.85],[0.35,0.85]] as const;

function lightAt({ plan, lights, top = plan.ceiling }: LitRoom, spread: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, index?: LightIndex): number {
  const origin: Place = [x+nx*0.01,y+ny*0.01,z+nz*0.01];
  let sky = spread;
  for (const { centre, normal, width, height, depth } of plan.openings) {
    const [dx, dy, dz] = [centre[0] - x, centre[1] + height / 2 - y, centre[2] - z];
    const square = dx * dx + dy * dy + dz * dz + 0.02;
    const distance = Math.sqrt(square);
    const leaving = Math.max(0, (dx * normal[0] + dz * normal[1]) / distance);
    const facing = Math.max(0, (dx * nx + dy * ny + dz * nz) / distance * 0.8 + 0.2);
    const area = width * height;
    let visibility=1;
    if(index){
      if(!facing || !leaving) continue;
      let clear=0;
      for(const [s,t] of aperturePoints) {
        if(!index.blocked(origin,[centre[0]-normal[1]*width*s+normal[0]*depth/2,centre[1]+height*t,centre[2]+normal[0]*width*s+normal[1]*depth/2])) clear++;
      }
      visibility=clear/aperturePoints.length;
    }
    sky += (area * leaving * facing) / (Math.PI * square + area) * 0.75 * visibility;
  }
  if (ny < -0.5) sky *= top > plan.ceiling ? RAFTERS : CEILING;
  let fire = 0;
  for (const { at, strength } of lights) {
    const [dx, dy, dz] = [at[0] - x, at[1] - y, at[2] - z];
    const square = dx * dx + dy * dy + dz * dz;
    const facing = Math.max(0.12, ((dx * nx + dy * ny + dz * nz) / Math.sqrt(square + 1e-4)) * 0.75 + 0.25);
    if (index?.blocked(origin, at)) continue;
    fire += (strength * FIRE * facing) / (0.5 + square * 1.25);
  }
  if (ny < -0.5) fire *= 0.55;
  // 255 is the open air.
  return (Math.round(Math.min(1, sky) * 250) << 8) | Math.round(Math.min(1, fire) * 254);
}
