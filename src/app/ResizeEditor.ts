import * as THREE from 'three/webgpu';
import type { HouseScene } from '../engine/HouseScene';
import type { LabStage } from '../engine/LabStage';
import { SizeOverlay, type SizeGrip } from '../engine/SizeOverlay';
import { sketchHouse, type PartMove, type PartTurn } from '../library/index';
import { buildsWithFrame } from '../library/three/index';
import { isFreeForm, recipeOf, type Project } from './Project';
import type { PartChoice } from '../ui/PartBar';
import { groundPuller, groundStep, linePuller, moveText, ringHandle, turnPuller, turnStep, turnText, type Puller, type PullStep } from './pulls';
import { partsOf, pulledTo, pullHandle, roomOf, sizeHandles, sizeText, WHOLE, type Finished, type PartRing, type SizeHandle } from './resize';

export interface ResizeHost {
  project(): Project;
  /** The finger let go: one step that can be undone. */
  commit(project: Project): void;
  /** A pull began or ended. Until it ends the project is still the old one. */
  pulling(on: boolean): void;
  /** A pull changed what is asked for. */
  stepped(): void;
  /** What stopped the last pull, or null when nothing did. */
  refused(reason: string | null): void;
}

interface Pull {
  readonly pointerId: number;
  readonly element: HTMLElement | SVGElement;
  /** The grip that is held. */
  readonly id: string;
  /** The part it belongs to. */
  readonly part: string;
  readonly base: Project;
  readonly finished: Finished;
  readonly follow: Puller;
  step: PullStep;
  /** When the finger last asked for something that is not on screen yet. */
  asked: number;
}

const MOVE = 'move';
const TURN = 'turn';
const gripOf = (handle: SizeHandle): SizeGrip => ({ id: handle.id, at: handle.at, axis: handle.axis, shape: handle.id === 'place' ? 'both' : 'one', text: sizeText(handle, handle.value) });
const crossOf = ({ at, value }: PartMove): SizeGrip => ({ id: MOVE, at, axis: [1, 0, 0], shape: 'cross', text: moveText(value, value) });
const turnOfGrip = ({ at, value }: PartTurn): SizeGrip => ({ id: TURN, at, axis: [1, 0, 0], shape: 'turn', text: turnText(value) });

/** Pulls a house to another size by grips on the stage. The project hears of it when the finger lets go. */
export class ResizeEditor {
  private readonly overlay: SizeOverlay;
  private readonly caster = new THREE.Raycaster();
  private handles: readonly SizeHandle[] = [];
  private rings: readonly PartRing[] = [];
  private cross: PartMove | null = null;
  private turn: PartTurn | null = null;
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
      ring: (index, event, element) => this.grabRing(index, event, element),
      nudge: (id, steps, key) => (id === MOVE ? this.step(key) : id === TURN ? this.rotateStep(steps) : this.nudge(id, steps))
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

  /** What can be done with the part in hand, in a few words. */
  public get hint(): string {
    const bits = [
      ...(this.rings.length > 0 ? ['a ring'] : []),
      'an arrow',
      ...(this.cross ? ['the cross to move'] : []),
      ...(this.turn ? ['the curved arrow to rotate'] : [])
    ];
    return `Drag ${bits.length > 1 ? `${bits.slice(0, -1).join(', ')} or ${bits.at(-1)}` : bits[0]}`;
  }

  /** Without grips to be seen while a window is in hand. */
  public setShown(shown: boolean): void {
    this.overlay.setShown(shown);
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
      this.rings = [];
      this.cross = null;
      this.turn = null;
      this.known = null;
      this.overlay.frame([], []);
    }
    else if (this.known?.project !== project || this.known.finished.recipe !== finished.recipe) {
      const { handles, frame, rings, move, turn } = sizeHandles(project, finished, this.selected ?? WHOLE);
      this.handles = handles;
      this.rings = rings;
      this.cross = move;
      this.turn = turn;
      this.overlay.frame(frame, rings);
      this.known = { project, finished };
    }
    this.overlay.join(null);
    this.overlay.set(this.grips());
  }

  private grips(): SizeGrip[] {
    return [
      ...this.handles.map(gripOf),
      ...(this.cross ? [crossOf(this.cross)] : []),
      ...(this.turn ? [turnOfGrip(this.turn)] : [])
    ];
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
    const base = this.host.project();
    const sight = this.sight(event);
    const handle = this.handles.find((entry) => entry.id === id);
    if (handle) this.hold(id, event, element, handle.outline, handle.at, linePuller(base, handle, sight));
    else if (id === MOVE && this.cross) this.hold(id, event, element, this.handles[0]?.outline ?? [], this.cross.at, groundPuller(base, this.cross, sight));
    else if (id === TURN && this.turn) this.hold(id, event, element, this.handles[0]?.outline ?? [], this.turn.at, turnPuller(base, this.turn, sight));
  }

  private grabRing(index: number, event: PointerEvent, element: SVGElement): void {
    const [ring, width] = [this.rings[index], this.handles.find(({ id }) => id === 'width')];
    if (!ring || !width) return;
    const sight = this.sight(event);
    const middle = ring.points.reduce((sum, [x, , z]) => [sum[0] + x / ring.points.length, 0, sum[2] + z / ring.points.length] as const, [0, 0, 0] as readonly [number, number, number]);
    const handle = ringHandle(width, middle, sight, ring.points);
    this.hold('width', event, element, width.outline, handle.at, linePuller(this.host.project(), handle, sight));
  }

  private hold(id: string, event: PointerEvent, element: Pull['element'], outline: SizeHandle['outline'], at: SizeHandle['at'], follow: Puller): void {
    const { finished } = this.house;
    if (!finished || this.pull) return;
    const base = this.host.project();
    const text = this.grips().find((grip) => grip.id === id)?.text ?? '';
    this.pull = { pointerId: event.pointerId, element, id, part: this.selected ?? WHOLE, base, finished, follow, step: { project: base, at, text, conflict: null, line: null }, asked: 0 };
    element.setPointerCapture(event.pointerId);
    element.addEventListener('lostpointercapture', this.lost);
    this.stage.controls.enabled = false;
    this.house.beginSketch(outline);
    this.overlay.set(this.held(), id);
    this.host.pulling(true);
  }

  /** The grips, with the one in hand where the finger has taken it. */
  private held(): SizeGrip[] {
    const { id, step } = this.pull!;
    return this.grips().map((grip) => (grip.id === id ? { ...grip, at: step.at, text: step.text } : grip));
  }

  private readonly lost = (): void => {
    this.cancel();
  };

  private move(event: PointerEvent): void {
    const { pull } = this;
    if (!pull) return;
    const step = pull.follow(this.sight(event), this.joins !== event.shiftKey);
    if (!step || (step.text === pull.step.text && step.project === pull.step.project)) return;
    pull.step = step;
    this.host.stepped();
    pull.asked ||= event.timeStamp;
    this.stage.invalidate();
  }

  private draw(): boolean {
    const { pull } = this;
    if (!pull?.asked) return false;
    const { asked, id, step, finished } = pull;
    pull.asked = 0;
    const recipe = recipeOf(step.project);
    const sketch = sketchHouse(recipe);
    this.house.sketch(sketch, roomOf(recipe, finished, sketch), buildsWithFrame(recipe));
    if (this.rings.length > 0 || id === MOVE || id === TURN) {
      const { frame, rings } = sizeHandles(step.project, finished, pull.part);
      this.overlay.frame(frame, rings);
    }
    this.overlay.join(step.line);
    this.overlay.set(this.held(), id);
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
    if (pull.step.project === pull.base) {
      this.cancel();
      return;
    }
    this.end();
    this.house.releaseSketch();
    this.host.commit(pull.step.project);
    this.host.refused(pull.step.conflict);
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

  /** One step over the ground, the way an arrow key points on screen. */
  private step(key: string): void {
    const { cross } = this;
    const [across, ahead] = [{ ArrowLeft: -1, ArrowRight: 1 }[key] ?? 0, { ArrowDown: -1, ArrowUp: 1 }[key] ?? 0];
    if (!cross || this.pull || (!across && !ahead)) return;
    const { x, z } = new THREE.Vector3().setFromMatrixColumn(this.stage.camera.matrixWorld, 0);
    // The axis of the ground that runs most nearly to the right of the picture.
    const right = Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] as const : [0, Math.sign(z)] as const;
    const way = [right[0] * across + right[1] * ahead, right[1] * across - right[0] * ahead] as const;
    const base = this.host.project();
    const { project, conflict } = groundStep(base, cross, [cross.value[0] + way[0] * 0.1, cross.value[1] + way[1] * 0.1], false);
    if (project !== base) this.host.commit(project);
    this.host.refused(conflict);
  }

  /** Turns the selected shape by 15° steps with arrow keys. */
  private rotateStep(steps: number): void {
    const { turn } = this;
    if (!turn || this.pull || !steps) return;
    const base = this.host.project();
    const { project, conflict } = turnStep(base, turn, turn.value + steps * 15, true);
    if (project !== base) this.host.commit(project);
    this.host.refused(conflict);
  }

  /** The line of sight through a place on the page. */
  private sight({ clientX, clientY }: PointerEvent): THREE.Ray {
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect();
    this.caster.setFromCamera(new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), this.stage.camera);
    return this.caster.ray;
  }
}
