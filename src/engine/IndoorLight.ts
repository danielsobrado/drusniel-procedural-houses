import type { PerspectiveCamera } from 'three/webgpu';
import { HOUSE_SUN_SHAFTS, createDustMotes } from '../library/three/index';
import type { LabStage } from './LabStage';
import type { OpenHouse, OpenHouses } from './OpenHouses';
import { intoFrame } from './walkGround';

/** An eye that comes in from the street sees more after a moment. */
const INDOOR_EXPOSURE = 2.4;
const ADAPT_PER_SECOND = 1.6;
/** Neighbours farther away than this do not shade a window. */
const SHADES_WITHIN = 26;

/** The light of a walk: sunbeams in the nearest open house, and eyes that get used to a room. */
export class IndoorLight {
  private lit: OpenHouse | null = null;
  private adapted = 1;
  private wanted = 1;
  private readonly see = (camera: PerspectiveCamera): void => HOUSE_SUN_SHAFTS.see(camera.position);
  private readonly motes = createDustMotes();
  /** Dust only drifts while somebody is indoors to see it. */
  private readonly drift = (seconds: number): boolean => {
    if (this.stage.still) return false;
    this.motes.drift(seconds);
    return true;
  };
  private readonly task = (seconds: number): boolean => {
    this.adapted += (this.wanted - this.adapted) * (1 - Math.exp(-ADAPT_PER_SECOND * seconds));
    const there = Math.abs(this.wanted - this.adapted) < 0.004;
    if (there) this.adapted = this.wanted;
    this.stage.adapt(this.adapted);
    if (there) this.stage.tasks.delete(this.task);
    return !there;
  };

  public constructor(private readonly stage: LabStage, private readonly houses: OpenHouses) {
    stage.scene.add(this.motes.object);
    stage.beforeDrawing.add(this.see);
  }

  public visit(x: number, z: number, foot: number): void {
    const inside = this.houses.roomAt(x, z, foot);
    const wanted = inside ? INDOOR_EXPOSURE : 1;
    if (inside) this.stage.tasks.add(this.drift);
    else this.stage.tasks.delete(this.drift);
    if (wanted !== this.wanted) {
      this.wanted = wanted;
      this.stage.tasks.add(this.task);
    }
    const [nearest] = this.houses.entries.sort((a, b) => gap(a, x, z) - gap(b, x, z));
    const next = inside?.entry ?? nearest ?? null;
    if (next !== this.lit) {
      this.lit = next;
      this.aim();
    }
  }

  /** Lays the beams afresh, after the sun moved or another house was opened. */
  public aim(): void {
    const { lit } = this;
    if (!lit || !this.houses.entries.includes(lit)) {
      this.lit = null;
      HOUSE_SUN_SHAFTS.clear();
      return;
    }
    const { from, color, power, daylight, rays } = this.stage.sunlight;
    HOUSE_SUN_SHAFTS.density = 0.07 * rays;
    const around = this.houses.obstacles.filter((obstacle) => obstacle !== lit.obstacle && Math.hypot(obstacle.x - lit.obstacle.x, obstacle.z - lit.obstacle.z) < SHADES_WITHIN + obstacle.reach);
    HOUSE_SUN_SHAFTS.aim(lit.source, { from, color, power, daylight }, (x, y, z) => around.some((obstacle) => {
      const [lx, lz] = intoFrame(obstacle, x, z);
      const [tx, tz] = intoFrame({ x: 0, z: 0, yaw: obstacle.yaw }, from.x, from.z);
      return obstacle.walk.blocks(lx, y - (obstacle.y ?? 0), lz, tx, from.y, tz);
    }));
    this.stage.look();
  }

  public dispose(): void {
    this.stage.tasks.delete(this.task);
    this.stage.tasks.delete(this.drift);
    this.stage.beforeDrawing.delete(this.see);
    this.motes.dispose();
    this.stage.adapt(1);
    HOUSE_SUN_SHAFTS.clear();
  }
}

const gap = ({ obstacle }: OpenHouse, x: number, z: number): number => Math.hypot(obstacle.x - x, obstacle.z - z) - obstacle.reach;
