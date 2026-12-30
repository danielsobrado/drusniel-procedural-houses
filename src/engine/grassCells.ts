import { Box3, Frustum, Matrix4, Vector3, type Camera } from 'three/webgpu';

/** Numbers that place a tuft: x, z, height of the ground and size. */
export const TUFT = 4;
/** Metres from the eye at which a plainer tuft takes over, and at which only the ground's own colour is left. */
export const GRASS_REACHES = [20, 48, 105] as const;
/** Metres over which one kind gives way to the next, tuft by tuft. */
export const GRASS_BLEND = 4.5;

const CELL = 4;
/** Metres that blades lean out of their square, and that they grow. */
const LEAN = 0.6;
const TALLEST = 0.9;

interface Cell {
  readonly box: Box3;
  readonly tufts: Float32Array;
}

/** How many tufts of each kind lie in the buffers. */
export type GrassCounts = readonly number[];

/**
 * Tufts in squares of the meadow. For each look at it, the squares that the camera sees are copied together, one buffer for each
 * kind of tuft. A square on the border of two kinds goes into both, and the shader decides tuft by tuft.
 */
export class GrassCells {
  private cells: readonly Cell[] = [];
  private shown = '';
  private counts: number[] = GRASS_REACHES.map(() => 0);
  private readonly frustum = new Frustum();
  private readonly view = new Matrix4();
  private readonly eye = new Vector3();

  public fill(tufts: Float32Array, count: number): void {
    const squares = new Map<string, number[]>();
    for (let i = 0; i < count; i += 1) {
      const key = `${Math.floor((tufts[i * TUFT] as number) / CELL)} ${Math.floor((tufts[i * TUFT + 1] as number) / CELL)}`;
      const square = squares.get(key);
      if (square) square.push(i);
      else squares.set(key, [i]);
    }
    this.cells = [...squares].map(([key, members]) => {
      const [x, z] = key.split(' ').map((at) => Number(at) * CELL) as [number, number];
      const own = new Float32Array(members.length * TUFT);
      let [low, high] = [Infinity, -Infinity];
      members.forEach((from, to) => {
        own.set(tufts.subarray(from * TUFT, (from + 1) * TUFT), to * TUFT);
        const ground = tufts[from * TUFT + 2] as number;
        [low, high] = [Math.min(low, ground), Math.max(high, ground)];
      });
      return { box: new Box3(new Vector3(x - LEAN, low, z - LEAN), new Vector3(x + CELL + LEAN, high + TALLEST, z + CELL + LEAN)), tufts: own };
    });
    this.shown = '';
  }

  /** Copies what the camera sees into `buffers`. Null when that is what they hold already. */
  public collect(camera: Camera, share: number, buffers: readonly Float32Array[]): GrassCounts | null {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const picks: [cell: Cell, kinds: number][] = [];
    let key = String(share);
    this.cells.forEach((cell, index) => {
      if (share <= 0 || !this.frustum.intersectsBox(cell.box)) return;
      const nearest = cell.box.distanceToPoint(this.eye);
      const { min, max } = cell.box;
      const { x, y, z } = this.eye;
      const dx = Math.max(max.x - x, x - min.x);
      const dy = Math.max(max.y - y, y - min.y);
      const dz = Math.max(max.z - z, z - min.z);
      const farthest = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let kinds = 0;
      GRASS_REACHES.forEach((reach, kind) => {
        if (nearest < reach + GRASS_BLEND && farthest > (GRASS_REACHES[kind - 1] ?? 0) - GRASS_BLEND) kinds |= 1 << kind;
      });
      if (kinds === 0) return;
      picks.push([cell, kinds]);
      key += ` ${index}:${kinds}`;
    });
    if (key === this.shown) return null;
    this.shown = key;
    this.counts = buffers.map((buffer, kind) => {
      const limit = Math.floor(buffer.length / TUFT);
      let at = 0;
      for (const [{ tufts }, kinds] of picks) {
        if ((kinds & (1 << kind)) === 0) continue;
        // Tufts lie in a square in the order they were sown, so that the first of them are spread over all of it.
        const take = Math.min(Math.round((tufts.length / TUFT) * share), limit - at / TUFT);
        if (take <= 0) break;
        const some = tufts.subarray(0, take * TUFT);
        buffer.set(some, at);
        at += some.length;
      }
      return at / TUFT;
    });
    return this.counts;
  }
}
