import * as THREE from 'three/webgpu';
import type { HouseScene } from '../engine/HouseScene';
import type { LabStage } from '../engine/LabStage';
import { SizeOverlay, type SizeGrip } from '../engine/SizeOverlay';
import { sketchHouse } from '../library/index';
import { isFreeForm, recipeOf, type Project } from './Project';
import type { PartChoice } from '../ui/PartBar';
import { jointAt, partsOf, pulledTo, pullHandle, roomOf, sizeHandles, sizeText, WHOLE, type Finished, type SizeHandle } from './resize';

export interface ResizeHost {
  project(): Project;
  /** The finger let go: one step that can be undone. */
  commit(project: Project): void;
  /** A pull began or ended. Until it ends the project is still the old one. */
  pulling(on: boolean): void;
  /** What stopped the last pull, or null when nothing did. */
  refused(reason: string | null): void;
}

interface Pull {
  readonly pointerId: number;
  readonly element: HTMLElement;
  readonly handle: SizeHandle;
  readonly base: Project;
  readonly finished: Finished;
  /** Where the finger is, on the scale of the grip. */
  wanted: number;
  /** Where on the axis the finger took hold, metres. */
  readonly from: number;
  value: number;
  conflict: string | null;
  draft: Project;
  /** When the finger last asked for something that is not on screen yet. */
  asked: number;
}

const gripOf = (handle: SizeHandle, at = handle.at, text = sizeText(handle, handle.value)): SizeGrip => ({ id: handle.id, at, axis: handle.axis, both: handle.id === 'place', text });

/** Pulls a house to another size by grips on the stage. The project hears of it when the finger lets go. */
export class ResizeEditor {
  private readonly overlay: SizeOverlay;
  private readonly caster = new THREE.Raycaster();
  private handles: readonly SizeHandle[] = [];
  private part = WHOLE;
  private known: { readonly project: Project; readonly finished: Finished } | null = null;
  private active = false;
  private pull: Pull | null = null;
  /** Whether a pull is taken to what it nearly meets. Shift turns it round. */
  public joins = true;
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

  /** What can be taken hold of. The first is the house, or its first building. */
  public choices(): readonly PartChoice[] {
    const project = this.host.project();
    const { parts } = partsOf(project);
    return isFreeForm(project) ? parts : [{ id: WHOLE, label: 'House', kind: 'house' }, ...parts];
  }

  /** The part that has the grips. One that is gone gives them back to the house. */
  public get selected(): string | null {
    const choices = this.choices();
    return (choices.find(({ id }) => id === this.part) ?? choices[0])?.id ?? null;
  }

  /** Whether the chosen part can be pulled, and not only built on to. */
  public get hasGrips(): boolean {
    return this.handles.length > 0;
  }

  /** Pixels at the bottom of the stage where no grip can be reached. */
  public setCovered(pixels: number): void {
    this.overlay.setCovered(pixels);
  }

  /** The way the part with the grips stands out of the house, and the box round it. Null for the house itself. */
  public get standing(): { readonly facing: readonly [number, number, number]; readonly box: THREE.Box3 } | null {
    const { selected } = this;
    const part = partsOf(this.host.project()).parts.find(({ id }) => id === selected);
    const facing = part?.grips.find(({ measure }) => measure === 'depth')?.axis;
    if (!part || part.kind === 'house' || !facing) return null;
    return { facing, box: new THREE.Box3().setFromPoints([...part.outline, ...part.grips.map(({ at }) => at)].map((corner) => new THREE.Vector3(...corner))) };
  }

  public select(part: string): void {
    if (this.pull) return;
    this.part = part;
    this.known = null;
    this.render();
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
    if (!this.active || !finished) {
      this.handles = [];
      this.known = null;
      this.overlay.frame([]);
    }
    else if (this.known?.project !== project || this.known.finished.recipe !== finished.recipe) {
      const { handles, frame } = sizeHandles(project, finished, this.selected ?? WHOLE);
      this.handles = handles;
      this.overlay.frame(frame);
      this.known = { project, finished };
    }
    this.overlay.join(null);
    this.overlay.set(this.handles.map((handle) => gripOf(handle)));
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
    this.pull = { pointerId: event.pointerId, element, handle, base, finished, from: this.along(handle, event), wanted: handle.value, value: handle.value, conflict: null, draft: base, asked: 0 };
    element.setPointerCapture(event.pointerId);
    element.addEventListener('lostpointercapture', this.lost);
    this.stage.controls.enabled = false;
    this.house.beginSketch(handle.outline);
    this.overlay.set(this.handles.map((entry) => gripOf(entry)), id);
    this.host.pulling(true);
  }

  private readonly lost = (): void => {
    this.cancel();
  };

  private move(event: PointerEvent): void {
    const { pull } = this;
    if (!pull) return;
    const wanted = pulledTo(pull.handle, this.along(pull.handle, event) - pull.from, this.joins !== event.shiftKey);
    if (wanted === pull.wanted) return;
    pull.wanted = wanted;
    const { project, value, conflict } = pullHandle(pull.base, pull.handle, wanted);
    if (value === pull.value && conflict === pull.conflict) return;
    Object.assign(pull, { value, conflict, draft: value === pull.handle.value ? pull.base : project });
    pull.asked ||= event.timeStamp;
    this.stage.invalidate();
  }

  private draw(): boolean {
    const { pull } = this;
    if (!pull?.asked) return false;
    const { asked, handle, value, conflict, finished } = pull;
    pull.asked = 0;
    const recipe = recipeOf(pull.draft);
    const sketch = sketchHouse(recipe);
    this.house.sketch(sketch, roomOf(recipe, finished, sketch));
    const at = handle.at.map((place, axis) => place + (handle.axis[axis] as number) * (value - handle.value) * handle.rate) as unknown as SizeHandle['at'];
    this.overlay.join(conflict ? null : jointAt(handle, value)?.line ?? null);
    this.overlay.set(this.handles.map((entry) => (entry.id === handle.id ? gripOf(entry, at, sizeText(entry, value, conflict)) : gripOf(entry))), handle.id);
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
    this.host.refused(pull.conflict);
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
    const { project, value, conflict } = pullHandle(this.host.project(), handle, pulledTo(handle, steps * handle.step * handle.rate));
    if (value !== handle.value) this.host.commit(project);
    this.host.refused(conflict);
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
