import * as THREE from 'three/webgpu';
import type { LabStage } from './LabStage';

/** A grip to draw: a place in the house's frame and what stands beside it. */
export interface SizeGrip {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly text: string;
}

export interface SizeOverlayEvents {
  grab(id: string, event: PointerEvent, element: HTMLElement): void;
  /** An arrow key on a grip: one step more or less. */
  nudge(id: string, steps: number): void;
}

/** How near the edge of the stage a grip may come, CSS pixels. */
const EDGE = 64;
/** And how near to what covers it. */
const GAP = 24;
const NUDGES: Readonly<Record<string, number>> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };

/** Grips over the stage. They are buttons, so fingers, keys and screen readers find them. */
export class SizeOverlay {
  private readonly root = document.createElement('div');
  private readonly buttons = new Map<string, { readonly element: HTMLButtonElement; readonly at: THREE.Vector3 }>();
  private view = '';
  private covered = 0;

  public constructor(parent: HTMLElement, private readonly stage: LabStage, events: SizeOverlayEvents) {
    this.root.className = 'size-overlay';
    parent.append(this.root);
    const grip = ({ target }: Event): HTMLElement | null => (target as HTMLElement).closest<HTMLElement>('.size-handle');
    this.root.addEventListener('pointerdown', (event) => {
      const element = grip(event);
      if (!element || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      events.grab(element.dataset.size as string, event, element);
    });
    this.root.addEventListener('keydown', (event) => {
      const element = grip(event);
      const steps = NUDGES[event.key];
      if (!element || steps === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      events.nudge(element.dataset.size as string, steps);
    });
    stage.tasks.add(() => this.follow());
  }

  /** Pixels at the bottom that something else covers. */
  public setCovered(pixels: number): void {
    if (pixels === this.covered) return;
    this.covered = pixels;
    this.view = '';
    this.follow();
  }

  /** Grips stay the same elements while one of them is pulled. */
  public set(grips: readonly SizeGrip[], pulled: string | null = null): void {
    const gone = new Set(this.buttons.keys());
    for (const { id, at, text } of grips) {
      gone.delete(id);
      const button = this.buttons.get(id) ?? this.button(id);
      button.at.set(...at);
      button.element.classList.toggle('is-pulled', id === pulled);
      button.element.setAttribute('aria-label', text);
      (button.element.firstElementChild as HTMLElement).textContent = text;
    }
    for (const id of gone) {
      this.buttons.get(id)?.element.remove();
      this.buttons.delete(id);
    }
    this.root.classList.toggle('is-pulling', pulled !== null);
    this.view = '';
    this.follow();
  }

  private button(id: string): { element: HTMLButtonElement; at: THREE.Vector3 } {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'size-handle';
    element.dataset.size = id;
    element.append(document.createElement('span'));
    this.root.append(element);
    const button = { element, at: new THREE.Vector3() };
    this.buttons.set(id, button);
    return button;
  }

  private follow(): boolean {
    if (this.buttons.size === 0) return false;
    const { camera } = this.stage;
    const { clientWidth: width, clientHeight: height } = this.root;
    const view = `${width} ${height} ${camera.matrixWorld.elements.join()} ${camera.projectionMatrix.elements.join()}`;
    if (view === this.view) return false;
    this.view = view;
    const place = new THREE.Vector3();
    for (const { element, at } of this.buttons.values()) {
      place.copy(at).project(camera);
      element.hidden = place.z >= 1;
      // A grip whose end of the house is out of the picture waits at the edge.
      const x = THREE.MathUtils.clamp(((place.x + 1) / 2) * width, EDGE, width - EDGE);
      const y = THREE.MathUtils.clamp(((1 - place.y) / 2) * height, EDGE, height - Math.max(EDGE, this.covered + GAP));
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      element.classList.toggle('is-left', x > width * 0.6);
    }
    return false;
  }
}
