import type { DoorPlace } from '../app/pathStroke';
import { LAB } from '../config/labConfig';

const { width, length, bend, straight, curve } = LAB.approach;

/** One curve in the door's frame for the earth, grass clearance and threshold. */
export function approach(doors: readonly DoorPlace[], x: number, z: number) {
  const door = doors.reduce<DoorPlace | undefined>((best, next) =>
    !best || next.outZ > best.outZ || (next.outZ === best.outZ && next.z > best.z) ? next : best, undefined)
    ?? { x, z, outX: 0, outZ: 1 };
  const { outX, outZ } = door;
  const offset = (distance: number): number => {
    const t = Math.max(0, Math.min(1, (distance - straight) / curve));
    return bend * t * t * (3 - 2 * t);
  };
  return {
    clear(px: number, pz: number): boolean {
      const dx = px - door.x, dz = pz - door.z;
      const along = dx * outX + dz * outZ;
      return along > -width / 2 && along < length && Math.abs(dx * outZ - dz * outX - offset(along)) < width * 0.45;
    },
    paint(context: CanvasRenderingContext2D): void {
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(door.x, door.z);
      for (let along = 1; along <= length; along++) {
        const side = offset(along);
        context.lineTo(door.x + outX * along + outZ * side, door.z + outZ * along - outX * side);
      }
      context.stroke();
    }
  };
}
