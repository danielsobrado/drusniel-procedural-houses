import * as THREE from 'three/webgpu';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraView } from './view';

const FLIGHT_MS = 380;
/** Straight down is singular for orbit controls, so the top view leans a little. */
const TOP_LEAN = 0.001;
const SIDE_LIFT = 0.12;

const DIRECTIONS: Readonly<Record<string, readonly [number, number, number]>> = {
  front: [0, SIDE_LIFT, 1],
  right: [1, SIDE_LIFT, 0],
  back: [0, SIDE_LIFT, -1],
  left: [-1, SIDE_LIFT, 0],
  top: [0, 1, TOP_LEAN]
};

/** Named views, bookmarks and the flights between them. */
export class CameraRig {
  private frame = 0;
  private goal: CameraView | null = null;

  public constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly controls: OrbitControls,
    private readonly onMove: () => void
  ) {
    controls.addEventListener('start', () => this.stop());
  }

  public view(): CameraView {
    return { position: this.camera.position.toArray(), target: this.controls.target.toArray() };
  }

  /** Ends a flight where it was going. */
  public land(): void {
    if (this.goal) this.set(this.goal);
  }

  /** Look at the present target from one of the named sides. */
  public look(side: string): void {
    const { target } = this.controls;
    const distance = this.camera.position.distanceTo(target);
    const position = new THREE.Vector3(...(DIRECTIONS[side] ?? [0, SIDE_LIFT, 1]))
      .normalize()
      .multiplyScalar(distance)
      .add(target);
    this.fly({ position: position.toArray(), target: target.toArray() });
  }

  /** Moves the point of view to look at a world spot while keeping the current angle. */
  public focus(
    point: THREE.Vector3,
    { lift = 0, minDistance = 4, maxDistance = 24 }: { readonly lift?: number; readonly minDistance?: number; readonly maxDistance?: number } = {}
  ): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const current = offset.length();
    const distance = THREE.MathUtils.clamp(current || minDistance, minDistance, maxDistance);
    if (current > 1e-4) offset.multiplyScalar(distance / current);
    else offset.set(0, distance * 0.4, distance * 0.9);
    const target = new THREE.Vector3(point.x, point.y + lift, point.z);
    const position = target.clone().add(offset);
    position.y = Math.max(point.y + 0.6, position.y);
    this.fly({ position: position.toArray(), target: target.toArray() });
  }

  public set({ position, target }: CameraView): void {
    this.stop();
    this.camera.position.fromArray(position);
    this.controls.target.fromArray(target);
    this.controls.update();
  }

  /** Swing round the target, so a flight never cuts through the house. */
  public fly({ position, target }: CameraView): void {
    this.stop();
    this.goal = { position, target };
    const fromTarget = this.controls.target.clone();
    const toTarget = new THREE.Vector3(...target);
    const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(fromTarget));
    const to = new THREE.Spherical().setFromVector3(new THREE.Vector3(...position).sub(toTarget));
    const turn = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
    const started = performance.now();
    const step = (time: number): void => {
      const share = Math.min(1, Math.max(0, (time - started) / FLIGHT_MS));
      const eased = 1 - (1 - share) ** 3;
      const place = new THREE.Spherical(
        THREE.MathUtils.lerp(from.radius, to.radius, eased),
        THREE.MathUtils.lerp(from.phi, to.phi, eased),
        from.theta + turn * eased
      );
      this.controls.target.lerpVectors(fromTarget, toTarget, eased);
      this.camera.position.setFromSpherical(place).add(this.controls.target);
      this.onMove();
      this.frame = share < 1 ? requestAnimationFrame(step) : 0;
      if (share >= 1) this.goal = null;
    };
    this.frame = requestAnimationFrame(step);
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.goal = null;
  }
}
