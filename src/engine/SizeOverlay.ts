import * as THREE from 'three/webgpu';
import type { LabStage } from './LabStage';

type Triple = readonly [number, number, number];
type Edge = readonly [Triple, Triple];

/** A grip to draw: a place in the house's frame and what stands beside it. */
export interface SizeGrip {
  readonly id: string;
  readonly at: Triple;
  /** The way it can be pulled: its arrow points there. */
  readonly axis: Triple;
  /** It goes both ways from where it stands. */
  readonly both: boolean;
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

const ONE_WAY = 'M3 9.500h12V4l13 12-13 12v-5.500H3z';
const BOTH_WAYS = 'M1.500 16 12 5.500V12h8V5.500L30.500 16 20 26.500V20h-8v6.500z';
/** Metres along an axis from which its direction on screen is taken. */
const AHEAD = 0.4;

/** Grips over the stage. They are buttons, so fingers, keys and screen readers find them. */
export class SizeOverlay {
  private readonly root = document.createElement('div');
  private readonly buttons = new Map<string, { readonly element: HTMLButtonElement; readonly text: HTMLElement; readonly at: THREE.Vector3; readonly axis: THREE.Vector3 }>();
  private readonly lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private edges: readonly Edge[] = [];
  private joint: Edge | null = null;
  private view = '';
  private covered = 0;

  public constructor(parent: HTMLElement, private readonly stage: LabStage, events: SizeOverlayEvents) {
    this.root.className = 'size-overlay';
    this.lines.innerHTML = '<path class="size-frame"/><path class="size-joint"/>';
    this.lines.setAttribute('aria-hidden', 'true');
    this.root.append(this.lines);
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

  /** Edges of what the grips belong to, drawn as a dashed frame through the house. */
  public frame(edges: readonly Edge[]): void {
    this.edges = edges;
    this.view = '';
    this.follow();
  }

  /** Where the pulled side meets something, or null. */
  public join(line: Edge | null): void {
    if (line === this.joint) return;
    this.joint = line;
    this.view = '';
  }

  /** Grips stay the same elements while one of them is pulled. */
  public set(grips: readonly SizeGrip[], pulled: string | null = null): void {
    const gone = new Set(this.buttons.keys());
    for (const { id, at, axis, both, text } of grips) {
      gone.delete(id);
      const button = this.buttons.get(id) ?? this.button(id, both);
      button.at.set(...at);
      button.axis.set(...axis);
      button.element.classList.toggle('is-pulled', id === pulled);
      button.element.setAttribute('aria-label', text);
      button.text.textContent = text;
    }
    for (const id of gone) {
      this.buttons.get(id)?.element.remove();
      this.buttons.delete(id);
    }
    this.root.classList.toggle('is-pulling', pulled !== null);
    this.view = '';
    this.follow();
  }

  private button(id: string, both: boolean) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'size-handle';
    element.dataset.size = id;
    element.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${both ? BOTH_WAYS : ONE_WAY}"/></svg>`;
    const text = document.createElement('span');
    element.append(text);
    this.root.append(element);
    const button = { element, text, at: new THREE.Vector3(), axis: new THREE.Vector3() };
    this.buttons.set(id, button);
    return button;
  }

  private follow(): boolean {
    if (this.buttons.size === 0 && this.edges.length === 0) return false;
    const { camera } = this.stage;
    const { clientWidth: width, clientHeight: height } = this.root;
    const view = `${width} ${height} ${camera.matrixWorld.elements.join()} ${camera.projectionMatrix.elements.join()}`;
    if (view === this.view) return false;
    this.view = view;
    const place = new THREE.Vector3();
    const trace = (edges: readonly Edge[]): string => edges.flatMap((edge) => {
      const ends = edge.map((end) => place.set(...end).project(camera).z < 1 ? `${(((place.x + 1) / 2) * width).toFixed(1)} ${(((1 - place.y) / 2) * height).toFixed(1)}` : null);
      return ends.includes(null) ? [] : [`M${ends.join('L')}`];
    }).join('');
    this.lines.children[0]!.setAttribute('d', trace(this.edges));
    this.lines.children[1]!.setAttribute('d', trace(this.joint ? [this.joint] : []));
    for (const { element, at, axis } of this.buttons.values()) {
      place.copy(at).addScaledVector(axis, AHEAD).project(camera);
      const [ax, ay] = [place.x * width, -place.y * height];
      place.copy(at).project(camera);
      element.hidden = place.z >= 1;
      element.style.setProperty('--turn', `${Math.atan2(ay + place.y * height, ax - place.x * width).toFixed(3)}rad`);
      // A grip whose end of the house is out of the picture waits at the edge.
      const x = THREE.MathUtils.clamp(((place.x + 1) / 2) * width, EDGE, width - EDGE);
      const y = THREE.MathUtils.clamp(((1 - place.y) / 2) * height, EDGE, height - Math.max(EDGE, this.covered + GAP));
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      element.classList.toggle('is-left', x > width * 0.6);
    }
    return false;
  }
}
