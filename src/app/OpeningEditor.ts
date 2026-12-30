import * as THREE from 'three/webgpu';
import type { LabStage } from '../engine/LabStage';
import { SizeOverlay, type SizeGrip } from '../engine/SizeOverlay';
import { editableOpenings, moveOpening, type EditableOpening, type OpeningPlace } from '../library/index';
import { plainRecipe, type Project } from './Project';

export interface OpeningHost {
  project(): Project;
  /** `commit` ends a step that can be undone; before it every step belongs to one drag. */
  change(project: Project, commit: boolean): void;
  /** Gives the running drag up. */
  cancel(): void;
  /** Nothing is being built: the next step may be asked for. */
  ready(): boolean;
  /** How far away the house is at a place of the page, as far as that is known. */
  distance(at: { readonly clientX: number; readonly clientY: number }): number | null;
  /** Another window is held, or none. */
  select(opening: EditableOpening | null): void;
  refused(reason: string | null): void;
  /** A step of a drag, to be heard. */
  stepped(): void;
  /** Whether clicking a window directly should activate Shape mode and select it. */
  canSelect?(): boolean;
  /** Activates Shape mode when a window is clicked directly. */
  activate?(): void;
}

type Grip = 'body' | 'wide' | 'tall';

interface Drag {
  readonly pointerId: number;
  readonly grip: Grip;
  readonly opening: EditableOpening;
  /** The edits before it, and where the finger took hold: along the wall and up it. */
  readonly base: Project;
  readonly from: readonly [number, number];
  asked: Project;
  moved: boolean;
}

/** Slack round a small window, metres, and how far behind the face of the house it may lie. */
const SLACK = 0.18;
const BEHIND = 1.1;
/** Pixels a finger moves before it drags. */
const STILL = 4;
const STEP = 0.1;
/** Grips stand this far off the window, so that both can be reached. */
const OFF = 0.42;

const snapped = (value: number): number => Math.round(value / STEP) * STEP;

/** Slides windows and doors along the walls of a house, and pulls windows larger. The house follows while the finger moves. */
export class OpeningEditor {
  private readonly overlay: SizeOverlay;
  private readonly canvas: HTMLCanvasElement;
  private readonly caster = new THREE.Raycaster();
  private active = false;
  private known: { readonly project: Project; readonly openings: readonly EditableOpening[] } | null = null;
  private key: string | null = null;
  private pointed: string | null = null;
  private drag: Drag | null = null;
  private hover: { readonly clientX: number; readonly clientY: number } | null = null;
  private hoverDirty = false;
  private clickFrom: { readonly id: number; readonly x: number; readonly y: number; readonly at: number } | null = null;

  public constructor(viewport: HTMLElement, private readonly stage: LabStage, private readonly host: OpeningHost) {
    this.canvas = stage.renderer.domElement;
    this.overlay = new SizeOverlay(viewport, stage, {
      grab: (id, event) => this.grab(id as Grip, event),
      ring: () => undefined,
      nudge: (id, steps) => this.nudge(id === 'wide' ? [0, 0, steps, 0] : [0, 0, 0, steps])
    });
    // Before the camera controls hear of it, so that a finger on a window does not turn the camera too.
    this.canvas.addEventListener('pointerdown', (event) => this.press(event), { capture: true });
    this.canvas.addEventListener('pointermove', (event) => {
      if ((this.active || this.host.canSelect?.()) && !this.drag && event.pointerType === 'mouse' && event.buttons === 0) {
        this.hover = { clientX: event.clientX, clientY: event.clientY };
        this.hoverDirty = true;
      } else if (this.hover) {
        this.hover = null;
        this.hoverDirty = false;
        this.point(null);
      }
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.hoverDirty = false;
      this.point(null);
    });
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.drag?.pointerId) this.move(event);
    });
    window.addEventListener('pointerup', (event) => {
      if (event.pointerId === this.drag?.pointerId) this.release();
      else this.releaseClick(event);
    });
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === this.drag?.pointerId) this.cancel();
      if (event.pointerId === this.clickFrom?.id) this.clickFrom = null;
    });
    window.addEventListener('blur', () => {
      this.clickFrom = null;
      this.cancel();
    });
    this.canvas.addEventListener('lostpointercapture', (event) => {
      if (event.pointerId === this.drag?.pointerId) this.cancel();
    });
    // Once a frame: build the next drag step and update hover at most once per frame (never per mousemove).
    stage.tasks.add(() => {
      if (this.hoverDirty && !this.drag) {
        this.hoverDirty = false;
        this.point(this.hover && (this.active || this.host.canSelect?.()) ? this.find(this.hover)?.key ?? null : null);
      }
      const { drag } = this;
      if (drag && drag.asked !== host.project() && host.ready()) host.change(drag.asked, false);
      return false;
    });
  }

  /** A window is dragged, or a mouse is over one: nothing else is pointed at. */
  public get pointing(): boolean {
    return this.drag !== null || this.pointed !== null;
  }

  /** The window or door that has the grips. */
  public get selected(): EditableOpening | null {
    return this.active ? this.openings().find(({ key }) => key === this.key) ?? null : null;
  }

  public setActive(active: boolean): void {
    if (active === this.active) return;
    if (!active) this.cancel();
    this.active = active;
    if (!active) this.choose(null);
    this.point(null);
  }

  /** Lets go of the window. False when none was held. */
  public clear(): boolean {
    if (this.cancel()) return true;
    if (this.key === null) return false;
    this.choose(null);
    return true;
  }

  /** Puts frame and grips where the window of the project is. */
  public render(): void {
    if (!this.active) {
      const near = this.pointed ? this.openings().find((opening) => opening.key === this.pointed) : undefined;
      this.overlay.frame(near ? near.corners.map((corner, index) => [corner, near.corners[(index + 1) % 4]!] as const) : []);
      this.overlay.set([]);
      return;
    }
    const shown = this.drag ? this.openings(this.drag.asked) : this.openings();
    const [held, near] = [this.key, this.pointed].map((key) => shown.find((opening) => opening.key === key));
    this.overlay.frame([held, near === held ? undefined : near].flatMap((opening) => (opening ? opening.corners.map((corner, index) => [corner, opening.corners[(index + 1) % 4]!] as const) : [])));
    this.overlay.set(held && !held.door ? gripsOf(held) : [], this.drag && this.drag.grip !== 'body' ? this.drag.grip : null);
  }

  /** Moves the window in hand by an arrow key. False when none is. */
  public step(key: string): boolean {
    const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[key];
    const { selected } = this;
    if (!by || !selected) return false;
    // To the right of the picture, whichever way its wall counts.
    const { x, z } = new THREE.Vector3().setFromMatrixColumn(this.stage.camera.matrixWorld, 0);
    this.nudge([by[0]! * (x * selected.way[0] + z * selected.way[2] < 0 ? -1 : 1), by[1]!, 0, 0]);
    return true;
  }

  /** Puts the window in hand back where it was designed. */
  public restore(): void {
    const { key } = this;
    const project = this.host.project();
    const { openings: { [key ?? '']: moved, ...others } = {}, ...edits } = project.edits;
    if (key !== null && moved) this.host.change({ ...project, edits: Object.keys(others).length > 0 ? { ...edits, openings: others } : edits }, true);
  }

  private openings(project = this.host.project()): readonly EditableOpening[] {
    if (this.known?.project !== project) this.known = { project, openings: editableOpenings(plainRecipe(project), project.edits) };
    return this.known.openings;
  }

  private choose(key: string | null): void {
    this.key = key;
    this.host.select(this.selected);
    this.render();
  }

  private point(key: string | null): void {
    if (key === this.pointed) return;
    this.pointed = key;
    this.canvas.classList.toggle('is-sliding', key !== null);
    this.render();
    this.stage.look();
  }

  private sight({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): THREE.Ray {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    this.caster.setFromCamera(new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), this.stage.camera);
    return this.caster.ray;
  }

  /** The window or door under a pointer, unless another part of the house hides it. */
  private find(place: { readonly clientX: number; readonly clientY: number }): EditableOpening | null {
    const sight = this.sight(place);
    let [found, nearest]: [EditableOpening | null, number] = [null, Infinity];
    for (const opening of this.openings()) {
      const spot = onWall(sight, opening);
      if (!spot || spot.far >= nearest) continue;
      if (Math.abs(spot.along - opening.along) > opening.width / 2 + SLACK || spot.up < opening.foot - SLACK || spot.up > opening.foot + opening.height + SLACK) continue;
      [found, nearest] = [opening, spot.far];
    }
    const house = found && this.host.distance(place);
    return house !== null && house < nearest - BEHIND ? null : found;
  }

  private press(event: PointerEvent): void {
    this.hover = null;
    this.hoverDirty = false;
    if (this.drag || event.button !== 0 || !event.isPrimary) return;
    if (!this.active) {
      // Outside Shape mode, never block camera drags on pointerdown; select a window only on a clean click.
      this.clickFrom = this.host.canSelect?.() ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp } : null;
      return;
    }
    const found = this.find(event);
    if (!found) {
      if (this.key !== null) this.choose(null);
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    this.choose(found.key);
    this.begin('body', event);
  }

  private releaseClick(event: PointerEvent): void {
    const start = this.clickFrom;
    this.clickFrom = null;
    if (!start || start.id !== event.pointerId || this.active || !this.host.canSelect?.()) return;
    if (event.timeStamp - start.at > 420 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > STILL + 2) return;
    const found = this.find(event);
    if (!found) return;
    this.host.activate?.();
    if (this.active) this.choose(found.key);
  }

  private grab(grip: Grip, event: PointerEvent): void {
    if (!this.drag) this.begin(grip, event);
  }

  private begin(grip: Grip, event: PointerEvent): void {
    const opening = this.selected;
    const spot = opening && onWall(this.sight(event), opening);
    if (!opening || !spot) return;
    const base = this.host.project();
    this.drag = { pointerId: event.pointerId, grip, opening, base, from: [spot.along, spot.up], asked: base, moved: false };
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or non-capturable pointer events still end on window pointerup.
    }
    this.stage.controls.enabled = false;
    this.start = [event.clientX, event.clientY];
    this.point(null);
  }

  private start: readonly [number, number] = [0, 0];

  private move(event: PointerEvent): void {
    const { drag } = this;
    if (!drag || (!drag.moved && Math.hypot(event.clientX - this.start[0], event.clientY - this.start[1]) < STILL)) return;
    const { opening, grip, base, from } = drag;
    const spot = onWall(this.sight(event), opening);
    if (!spot) return;
    drag.moved = true;
    const [across, up] = [snapped(spot.along - from[0]), snapped(spot.up - from[1])];
    const next = this.placed(base, opening, grip === 'body' ? { ...opening, along: opening.along + across, foot: opening.foot + up }
      : grip === 'wide' ? { ...opening, width: opening.width + across * 2 } : { ...opening, height: opening.height + up });
    if (JSON.stringify(next.edits) === JSON.stringify(drag.asked.edits)) return;
    drag.asked = next;
    this.host.stepped();
    this.render();
    this.stage.invalidate();
  }

  private placed(project: Project, { key }: EditableOpening, asked: OpeningPlace): Project {
    const { edits, place, conflict } = moveOpening(plainRecipe(project), project.edits, key, asked);
    this.host.refused(place ? null : conflict);
    return place ? { ...project, edits } : project;
  }

  private release(): void {
    const { drag } = this;
    this.end();
    if (drag && drag.asked !== drag.base) this.host.change(drag.asked, true);
    this.render();
  }

  private cancel(): boolean {
    if (!this.drag) return false;
    this.end();
    this.host.cancel();
    this.render();
    return true;
  }

  private end(): void {
    const id = this.drag?.pointerId;
    this.drag = null;
    if (id !== undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    this.stage.controls.enabled = true;
  }

  private nudge([across, up, wide, tall]: readonly number[]): void {
    const { selected } = this;
    if (!selected || this.drag) return;
    const project = this.host.project();
    const next = this.placed(project, selected, {
      along: selected.along + across! * STEP, foot: selected.foot + up! * STEP, width: selected.width + wide! * STEP, height: selected.height + tall! * STEP
    });
    if (JSON.stringify(next.edits) !== JSON.stringify(project.edits)) this.host.change(next, true);
  }
}

/** Where a line of sight meets the wall of an opening, from outside. */
function onWall({ origin, direction }: THREE.Ray, { corners: [corner], out, way, along, width, foot }: EditableOpening): { readonly along: number; readonly up: number; readonly far: number } | null {
  const against = direction.x * out[0] + direction.z * out[2];
  if (against > -0.05) return null;
  const far = ((corner[0] - origin.x) * out[0] + (corner[2] - origin.z) * out[2]) / against;
  if (far <= 0) return null;
  const [x, y, z] = [origin.x + direction.x * far, origin.y + direction.y * far, origin.z + direction.z * far];
  return { along: along - width / 2 + (x - corner[0]) * way[0] + (z - corner[2]) * way[2], up: foot + y - corner[1], far };
}

function gripsOf({ corners: [low, right, top], way, width, height }: EditableOpening): SizeGrip[] {
  const [side, over] = [[0, 1, 2].map((k) => (right[k]! + top[k]!) / 2 + way[k]! * OFF), [0, 1, 2].map((k) => (low[k]! + right[k]!) / 2)] as [number[], number[]];
  return [
    { id: 'wide', at: side as [number, number, number], axis: way, shape: 'both', text: `Window ${width.toFixed(1)} m wide` },
    { id: 'tall', at: [over[0]!, top[1] + OFF, over[2]!], axis: [0, 1, 0], shape: 'both', text: `Window ${height.toFixed(1)} m high` }
  ];
}
