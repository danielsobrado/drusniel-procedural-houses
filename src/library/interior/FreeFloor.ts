import type { Frame } from './RoomBuilder';
import { ROOM_CELL, type RoomPlan } from './RoomPlan';

/** The floor of a room that nothing stands on yet, kept beside the plan so that the plan stays what was built. */
export class FreeFloor {
  private readonly taken: Uint8Array;

  public constructor(private readonly room: RoomPlan) {
    this.taken = new Uint8Array(room.cells.length);
  }

  public has(x: number, z: number): boolean {
    return this.room.has(x, z) && this.taken[this.index(x, z)] === 0;
  }

  public take(x: number, z: number): void {
    if (this.room.has(x, z)) this.taken[this.index(x, z)] = 1;
  }

  public takeCircle(x: number, z: number, radius: number): void {
    for (let dx = -radius; dx <= radius; dx += ROOM_CELL) for (let dz = -radius; dz <= radius; dz += ROOM_CELL) if (Math.hypot(dx, dz) <= radius) this.take(x + dx, z + dz);
  }

  /** Keeps a straight way free. */
  public takeWay([x, z]: readonly [number, number], [toX, toZ]: readonly [number, number], radius: number): void {
    for (let t = 0; t <= 1; t += 0.05) this.takeCircle(x + (toX - x) * t, z + (toZ - z) * t, radius);
  }

  public takeBox(frame: Frame, x0: number, x1: number, z0: number, z1: number): void {
    covers(frame, x0, x1, z0, z1, (x, z) => {
      this.take(x, z);
      return true;
    });
  }

  private index(x: number, z: number): number {
    return Math.floor((z - this.room.z0) / ROOM_CELL) * this.room.columns + Math.floor((x - this.room.x0) / ROOM_CELL);
  }
}

/** Whether every point of a rectangle in a frame passes, looked at a little closer together than the cells. */
export function covers(frame: Frame, x0: number, x1: number, z0: number, z1: number, test: (x: number, z: number) => boolean): boolean {
  const [cos, sin] = [Math.cos(frame.yaw), Math.sin(frame.yaw)];
  const [nx, nz] = [Math.max(1, Math.ceil((x1 - x0) / 0.09)), Math.max(1, Math.ceil((z1 - z0) / 0.09))];
  for (let i = 0; i <= nx; i += 1) {
    for (let k = 0; k <= nz; k += 1) {
      const [px, pz] = [x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * k) / nz];
      if (!test(frame.x + px * cos + pz * sin, frame.z - px * sin + pz * cos)) return false;
    }
  }
  return true;
}
