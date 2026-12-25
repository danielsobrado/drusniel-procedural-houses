import * as THREE from 'three/webgpu';
import { LAB } from '../config/labConfig';
import { pushOutOfWalls, type HouseWallSegments } from '../library/collision';
import type { LabStage } from './LabStage';
import type { CameraView } from './view';

export interface Obstacle {
  readonly walls: HouseWallSegments;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** How far its walls lie from its origin. */
  readonly reach: number;
}

const LOOK_RATE = 0.0042;
const STEEPEST = 1.35;
const EASE = 10;
const BOB = { height: 0.028, stride: 1.55 };
const EDGE = 130;
/** Pushed this far, the stick means running. */
const RUN_AT = 0.92;

const KEYS: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0]
};

/** Moves a circle out of every wall near it. */
export function keepOut(obstacles: readonly Obstacle[], x: number, z: number, radius: number): [number, number] {
  let [px, pz] = [x, z];
  for (const { walls, x: ox, z: oz, yaw, reach } of obstacles) {
    const dx = px - ox;
    const dz = pz - oz;
    if (Math.hypot(dx, dz) > reach + radius) continue;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const [lx, lz] = pushOutOfWalls(walls, dx * cos - dz * sin, dx * sin + dz * cos, radius);
    px = ox + lx * cos + lz * sin;
    pz = oz - lx * sin + lz * cos;
  }
  return [px, pz];
}

/** Walking among the houses at eye height, with keys or a thumb. */
export class Walker {
  private readonly held = new Set<string>();
  private readonly stop = new AbortController();
  private readonly pace = new THREE.Vector2();
  private readonly before: CameraView;
  private stick = { x: 0, y: 0 };
  private looking: { readonly id: number; x: number; y: number } | null = null;
  private pitch = 0;
  private walked = 0;
  private readonly task = (seconds: number): boolean => this.step(seconds);

  public constructor(
    private readonly stage: LabStage,
    private readonly obstacles: readonly Obstacle[],
    private readonly place: { x: number; z: number; yaw: number },
    pad: HTMLElement
  ) {
    // A flight that goes on would carry the walker off.
    stage.rig.land();
    this.before = stage.rig.view();
    stage.controls.enabled = false;
    stage.turntable = false;
    const { signal } = this.stop;
    const canvas = stage.renderer.domElement;
    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey) return;
      if (event.code in KEYS || event.key === 'Shift') {
        this.held.add(event.code in KEYS ? event.code : 'Shift');
        if (event.code in KEYS) event.preventDefault();
        stage.invalidate();
      }
    }, { signal });
    window.addEventListener('keyup', (event) => this.held.delete(event.code in KEYS ? event.code : event.key), { signal });
    window.addEventListener('blur', () => this.held.clear(), { signal });
    canvas.addEventListener('pointerdown', (event) => {
      if (this.looking) return;
      this.looking = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener('pointermove', (event) => this.look(event), { signal });
    for (const name of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(name, (event) => {
        if (this.looking?.id === event.pointerId) this.looking = null;
      }, { signal });
    }
    this.listenTo(pad, signal);
    stage.tasks.add(this.task);
    this.aim();
  }

  public dispose(): void {
    this.stop.abort();
    this.stage.tasks.delete(this.task);
    this.stage.controls.enabled = true;
    this.stage.rig.set(this.before);
    this.stage.invalidate();
  }

  private look(event: PointerEvent): void {
    if (this.looking?.id !== event.pointerId) return;
    this.place.yaw -= (event.clientX - this.looking.x) * LOOK_RATE;
    this.pitch = THREE.MathUtils.clamp(this.pitch - (event.clientY - this.looking.y) * LOOK_RATE, -STEEPEST, STEEPEST);
    this.looking.x = event.clientX;
    this.looking.y = event.clientY;
    this.aim();
  }

  private listenTo(pad: HTMLElement, signal: AbortSignal): void {
    const knob = pad.firstElementChild as HTMLElement;
    let id: number | null = null;
    const move = (event: PointerEvent): void => {
      if (event.pointerId !== id) return;
      const { left, top, width } = pad.getBoundingClientRect();
      const reach = width / 2;
      const [x, y] = [(event.clientX - left - reach) / reach, (event.clientY - top - reach) / reach];
      const length = Math.max(1, Math.hypot(x, y));
      this.stick = { x: x / length, y: -y / length };
      knob.style.transform = `translate(${(x / length) * reach * 0.6}px, ${(y / length) * reach * 0.6}px)`;
      this.stage.invalidate();
    };
    const release = (event: PointerEvent): void => {
      if (event.pointerId !== id) return;
      id = null;
      this.stick = { x: 0, y: 0 };
      knob.style.transform = '';
    };
    pad.addEventListener('pointerdown', (event) => {
      id = event.pointerId;
      pad.setPointerCapture(id);
      move(event);
    }, { signal });
    pad.addEventListener('pointermove', move, { signal });
    pad.addEventListener('pointerup', release, { signal });
    pad.addEventListener('pointercancel', release, { signal });
  }

  private step(seconds: number): boolean {
    let [side, ahead] = [this.stick.x, this.stick.y];
    for (const key of this.held) {
      const [x, y] = KEYS[key] ?? [0, 0];
      side += x;
      ahead += y;
    }
    const length = Math.hypot(side, ahead);
    const running = this.held.has('Shift') || Math.hypot(this.stick.x, this.stick.y) > RUN_AT;
    const speed = running ? LAB.walk.run : LAB.walk.speed;
    const wanted = length > 0.05 ? (Math.min(1, length) / length) * speed : 0;
    const ease = 1 - Math.exp(-EASE * seconds);
    this.pace.x += (side * wanted - this.pace.x) * ease;
    this.pace.y += (ahead * wanted - this.pace.y) * ease;
    if (this.pace.length() < 0.02) return false;
    const { yaw } = this.place;
    // Small steps, so that nobody runs through a thin wall.
    const steps = Math.max(1, Math.ceil((this.pace.length() * seconds) / (LAB.walk.radius * 0.6)));
    for (let i = 0; i < steps; i += 1) {
      const share = seconds / steps;
      const x = this.place.x + (this.pace.x * Math.cos(yaw) - this.pace.y * Math.sin(yaw)) * share;
      const z = this.place.z + (-this.pace.x * Math.sin(yaw) - this.pace.y * Math.cos(yaw)) * share;
      const [kx, kz] = keepOut(this.obstacles, x, z, LAB.walk.radius);
      const away = Math.max(1, Math.hypot(kx, kz) / EDGE);
      this.walked += Math.hypot(kx - this.place.x, kz - this.place.z);
      this.place.x = kx / away;
      this.place.z = kz / away;
    }
    this.aim();
    return true;
  }

  private aim(): void {
    const { camera } = this.stage;
    const { x, z, yaw } = this.place;
    camera.position.set(x, LAB.walk.eye + Math.sin((this.walked / BOB.stride) * Math.PI * 2) * BOB.height, z);
    camera.rotation.set(this.pitch, yaw, 0, 'YXZ');
    this.stage.look();
  }
}
