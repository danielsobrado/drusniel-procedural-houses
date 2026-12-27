import * as THREE from 'three/webgpu';
import type { HouseScene } from '../engine/HouseScene';
import type { LabStage } from '../engine/LabStage';
import { SizeOverlay } from '../engine/SizeOverlay';
import { sketchHouse, type HouseBounds } from '../library/index';
import { recipeOf, type Project } from './Project';
import { AXES, pulledTo, roomOf, sizeHandles, sizeText, withSize, type Finished, type SizeHandle } from './resize';

export interface ResizeHost {
  project(): Project;
  /** The finger let go: one step that can be undone. */
  commit(project: Project): void;
  /** A pull began or ended. Until it ends the project is still the old one. */
  pulling(on: boolean): void;
}

interface Pull {
  readonly pointerId: number;
  readonly element: HTMLElement;
  readonly handle: SizeHandle;
  readonly base: Project;
  readonly finished: Finished;
  /** Where on the axis the finger took hold, metres. */
  readonly from: number;
  value: number;
  draft: Project;
  /** When the finger last asked for something that is not on screen yet. */
  asked: number;
}

/** Pulls a house to another size by grips on the stage. The project hears of it when the finger lets go. */
export class ResizeEditor {
  private readonly overlay: SizeOverlay;
  private readonly caster = new THREE.Raycaster();
  private handles: readonly SizeHandle[] = [];
  private known: { readonly project: Project; readonly finished: Finished } | null = null;
  private active = false;
  private pull: Pull | null = null;
  /** Milliseconds from a move of the finger to the frame that shows it, of the last pulls. */
  public readonly waits: number[] = [];

  public constructor(viewport: HTMLElement, private readonly stage: LabStage, private readonly house: HouseScene, private readonly host: ResizeHost) {
    this.overlay = new SizeOverlay(viewport, stage, {
      grab: (id, event, element) => this.grab(id, event, element),
      nudge: (id, steps) => this.nudge(id, steps)
    });
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.pull?.pointerId) this.move(event);
    });
    window.addEventListener('pointerup', (event) => {
      if (event.pointerId === this.pull?.pointerId) this.release();
    });
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === this.pull?.pointerId) this.cancel();
    });
    window.addEventListener('blur', () => this.cancel());
    // Runs just before the stage draws, so what was asked since the last frame is in this one.
    stage.tasks.add(() => this.draw());
  }

  public get pulling(): boolean {
    return this.pull !== null;
  }

  public setActive(active: boolean): void {
    if (active === this.active) return;
    if (!active) this.cancel();
    this.active = active;
    this.known = null;
    this.render();
  }

  /** Why the house on stage cannot be pulled, or null when it can. */
  public reason(): string | null {
    const finished = this.house.finished;
    return finished ? sizeHandles(this.host.project(), finished).reason : null;
  }

  /** Puts the grips where the house of the project has its ends. */
  public render(): void {
    if (this.pull) {
      // Something else changed the house under the finger.
      if (this.host.project() !== this.pull.base) this.cancel();
      return;
    }
    const { finished } = this.house;
    const project = this.host.project();
    if (!this.active || !finished) this.handles = [];
    else if (this.known?.project !== project || this.known.finished.recipe !== finished.recipe) {
      this.handles = sizeHandles(project, finished).handles;
      this.known = { project, finished };
    }
    this.overlay.set(this.handles.map((handle) => ({ id: handle.id, at: handle.at, text: sizeText(handle, handle.value) })));
  }

  /** Puts the house back as it was. False when nothing was pulled. */
  public cancel(): boolean {
    if (!this.pull) return false;
    this.end();
    this.house.endSketch();
    this.render();
    return true;
  }

  private grab(id: string, event: PointerEvent, element: HTMLElement): void {
    const handle = this.handles.find((entry) => entry.id === id);
    const { finished } = this.house;
    if (!handle || !finished || this.pull) return;
    const base = this.host.project();
    this.pull = { pointerId: event.pointerId, element, handle, base, finished, from: this.along(handle, event), value: handle.value, draft: base, asked: 0 };
    element.setPointerCapture(event.pointerId);
    element.addEventListener('lostpointercapture', this.lost);
    this.stage.controls.enabled = false;
    this.house.beginSketch(this.marked(handle, roomOf(recipeOf(base), finished)), AXES[handle.id]);
    this.overlay.set(this.handles.map((entry) => ({ id: entry.id, at: entry.at, text: sizeText(entry, entry.value) })), id);
    this.host.pulling(true);
  }

  /** The room of the house up to the grip: its walls end below its roof. */
  private marked({ id, at }: SizeHandle, { min, max }: HouseBounds): HouseBounds {
    return AXES[id] === 1 ? { min, max: [max[0], at[1], max[2]] } : { min, max };
  }

  private readonly lost = (): void => {
    this.cancel();
  };

  private move(event: PointerEvent): void {
    const { pull } = this;
    if (!pull) return;
    const value = pulledTo(pull.handle, this.along(pull.handle, event) - pull.from);
    if (value === pull.value) return;
    pull.value = value;
    pull.draft = value === pull.handle.value ? pull.base : withSize(pull.base, pull.handle.id, value);
    pull.asked ||= event.timeStamp;
    this.stage.invalidate();
  }

  private draw(): boolean {
    const { pull } = this;
    if (!pull?.asked) return false;
    const { asked, handle, value, finished } = pull;
    pull.asked = 0;
    const recipe = recipeOf(pull.draft);
    const sketch = sketchHouse(recipe);
    this.house.sketch(sketch, roomOf(recipe, finished, sketch));
    const at = handle.at.map((place, axis) => place + (handle.axis[axis] as number) * (value - handle.value) * handle.rate) as unknown as SizeHandle['at'];
    this.overlay.set(this.handles.map((entry) => (entry.id === handle.id
      ? { id: entry.id, at, text: sizeText(entry, value) }
      : { id: entry.id, at: entry.at, text: sizeText(entry, entry.value) })), handle.id);
    // The frame goes out after this task; a message comes right behind it.
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      this.waits.push(performance.now() - asked);
      this.waits.splice(0, this.waits.length - 1000);
      port1.close();
    };
    port2.postMessage(0);
    return true;
  }

  private release(): void {
    const { pull } = this;
    if (!pull) return;
    if (pull.draft === pull.base) {
      this.cancel();
      return;
    }
    this.end();
    this.house.releaseSketch();
    this.host.commit(pull.draft);
  }

  private end(): void {
    const { pull } = this;
    if (!pull) return;
    this.pull = null;
    pull.element.removeEventListener('lostpointercapture', this.lost);
    if (pull.element.hasPointerCapture(pull.pointerId)) pull.element.releasePointerCapture(pull.pointerId);
    this.stage.controls.enabled = true;
    this.host.pulling(false);
  }

  private nudge(id: string, steps: number): void {
    const handle = this.handles.find((entry) => entry.id === id);
    if (!handle || this.pull) return;
    const value = pulledTo(handle, steps * handle.step * handle.rate);
    if (value !== handle.value) this.host.commit(withSize(this.host.project(), handle.id, value));
  }

  /** How far along a grip's axis the point nearest to the finger's line of sight lies, metres. */
  private along({ at, axis }: SizeHandle, { clientX, clientY }: PointerEvent): number {
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect();
    this.caster.setFromCamera(new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), this.stage.camera);
    const { origin, direction } = this.caster.ray;
    const way = new THREE.Vector3(...axis);
    const offset = new THREE.Vector3(...at).sub(origin);
    const slant = way.dot(direction);
    const spread = 1 - slant * slant;
    // Looking straight down the axis, a finger says nothing about it.
    return spread < 1e-4 ? this.pull?.from ?? 0 : (slant * offset.dot(direction) - offset.dot(way)) / spread;
  }
}
