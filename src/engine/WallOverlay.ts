import * as THREE from 'three/webgpu';
import { crossingNote, crossingWords } from '../ui/crossingWords';
import { pointOnWall, wallHeightAt, wallLine, nearestOnWall, type GroundPoint, type PathCrossing, type Wall } from '../library/walls/index';
import type { LabStage } from './LabStage';

export type WallHandle =
  | { readonly kind: 'point'; readonly id: string }
  | { readonly kind: 'opening'; readonly id: string }
  | { readonly kind: 'bend'; readonly id: string; readonly end: 'start' | 'end' }
  | { readonly kind: 'add'; readonly id: string }
  | { readonly kind: 'crossing'; readonly id: string };

export interface WallOverlayState {
  /** The line under the finger. */
  readonly stroke: readonly GroundPoint[];
  readonly bad: boolean;
  readonly wall: Wall | null;
  readonly handles: boolean;
  /** Where paths meet walls, to be marked. */
  readonly crossings: readonly PathCrossing[];
  readonly picked: WallHandle | null;
  /** The height of the raised ground whose edge `wall` is. */
  readonly raised: number | null;
}

interface Pin {
  readonly element: HTMLElement;
  readonly at: THREE.Vector3;
}

/** Segments shorter than this on screen show no button to add a point. */
const ROOM_FOR_ADD = 90;
const LIFT = 0.04;
const LABELS = { point: 'Point of the wall', opening: 'Opening', bend: 'Bend the wall', add: 'Add a point', crossing: 'Gate of a path' } as const;

/** Lines and handles over the stage. They are page elements, so fingers and screen readers find them. */
export class WallOverlay {
  private readonly root = document.createElement('div');
  private readonly stroke: SVGPolylineElement;
  private readonly outline: SVGPolylineElement;
  private readonly arms: SVGPolylineElement;
  private state: WallOverlayState = { stroke: [], bad: false, wall: null, handles: false, crossings: [], picked: null, raised: null };
  private pins: Pin[] = [];
  private view = '';
  /** How high the ground lies. What is drawn on it lies there too. */
  public land: (x: number, z: number) => number = () => 0;

  public constructor(parent: HTMLElement, private readonly stage: LabStage, onGrab: (handle: WallHandle, event: PointerEvent) => void, onPick: (handle: WallHandle) => void) {
    this.root.className = 'wall-overlay';
    this.root.innerHTML = '<svg aria-hidden="true"><polyline class="wall-outline"/><polyline class="wall-arms"/><polyline class="wall-stroke"/></svg>';
    [this.outline, this.arms, this.stroke] = this.root.querySelectorAll('polyline') as unknown as [SVGPolylineElement, SVGPolylineElement, SVGPolylineElement];
    parent.append(this.root);
    this.root.addEventListener('pointerdown', (event) => {
      const handle = (event.target as HTMLElement).dataset.handle;
      if (handle === undefined || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      onGrab(JSON.parse(handle) as WallHandle, event);
    });
    // Enter and Space click without a pointer.
    this.root.addEventListener('click', ({ target, detail }) => {
      const handle = (target as HTMLElement).dataset.handle;
      if (handle !== undefined && detail === 0) onPick(JSON.parse(handle) as WallHandle);
    });
    stage.tasks.add(() => this.follow());
  }

  public set(state: WallOverlayState): void {
    const { wall, handles, crossings, picked, bad } = state;
    this.state = state;
    this.stroke.classList.toggle('is-bad', bad);
    // Handles stay the same elements while one of them is dragged.
    const wanted: { handle: WallHandle; at: THREE.Vector3; crossing?: PathCrossing }[] = wall && handles ? this.wanted(wall, picked).map(({ handle, at }) => ({ handle, at: at.setY(at.y + (state.raised ?? this.land(at.x, at.z))) })) : [];
    for (const crossing of crossings) wanted.push({ handle: { kind: 'crossing', id: crossing.id }, at: new THREE.Vector3(crossing.x, (crossing.opening ? Math.min(1.1, crossing.opening.height / 2) : LIFT) + this.land(crossing.x, crossing.z), crossing.z), crossing });
    const kept = new Map(this.pins.map(({ element }) => [element.dataset.handle, element]));
    this.pins = wanted.map(({ handle, at, crossing }) => {
      const key = JSON.stringify(handle);
      const element = kept.get(key) ?? this.pin(handle, key);
      kept.delete(key);
      element.classList.toggle('is-picked', picked !== null && handle.kind === picked.kind && handle.id === picked.id);
      if (crossing) {
        element.dataset.state = crossing.state;
        element.dataset.note = crossingNote(crossing);
        element.setAttribute('aria-label', crossingWords(crossing));
      }
      return { element, at };
    });
    for (const element of kept.values()) element.remove();
    this.view = '';
    this.follow();
  }

  /** Metres on the ground that one pixel covers at a point. */
  public metresPerPixel(at: THREE.Vector3): number {
    const { camera } = this.stage;
    return (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.position.distanceTo(at)) / Math.max(1, this.root.clientHeight);
  }

  private pin(handle: WallHandle, key: string): HTMLElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `wall-handle is-${handle.kind}`;
    element.dataset.handle = key;
    element.setAttribute('aria-label', LABELS[handle.kind]);
    if (handle.kind === 'add') element.textContent = '+';
    this.root.append(element);
    return element;
  }

  private wanted(wall: Wall, picked: WallHandle | null): { handle: WallHandle; at: THREE.Vector3 }[] {
    const found: { handle: WallHandle; at: THREE.Vector3 }[] = [];
    const { anchors, segments } = wall.path;
    for (const segment of segments) {
      const { x, z } = pointOnWall(wall, { segmentId: segment.id, arcFraction: 0.5 });
      found.push({ handle: { kind: 'add', id: segment.id }, at: new THREE.Vector3(x, LIFT, z) });
    }
    for (const { id, position: [x, z] } of anchors) found.push({ handle: { kind: 'point', id }, at: new THREE.Vector3(x, LIFT, z) });
    for (const opening of wall.features) {
      const { x, z } = pointOnWall(wall, opening);
      found.push({ handle: { kind: 'opening', id: opening.id }, at: new THREE.Vector3(x, Math.min(opening.sill + opening.height / 2, wallHeightAt(wall, nearestOnWall(wall, { x, z }).along)), z) });
    }
    if (picked?.kind === 'point' || picked?.kind === 'bend') {
      for (const segment of segments) {
        for (const end of ['start', 'end'] as const) {
          const anchorId = end === 'start' ? segment.startAnchorId : segment.endAnchorId;
          if (picked.kind === 'point' ? anchorId !== picked.id : !this.meets(wall, picked, anchorId)) continue;
          const [x, z] = anchors.find(({ id }) => id === anchorId)?.position ?? [0, 0];
          const [hx, hz] = end === 'start' ? segment.startHandle : segment.endHandle;
          found.push({ handle: { kind: 'bend', id: segment.id, end }, at: new THREE.Vector3(x + hx, LIFT, z + hz) });
        }
      }
    }
    return found;
  }

  private meets(wall: Wall, { id, end }: Extract<WallHandle, { kind: 'bend' }>, anchorId: string): boolean {
    const segment = wall.path.segments.find((entry) => entry.id === id);
    return (end === 'start' ? segment?.startAnchorId : segment?.endAnchorId) === anchorId;
  }

  private follow(): boolean {
    const { camera } = this.stage;
    const { clientWidth: width, clientHeight: height } = this.root;
    const view = `${width} ${height} ${camera.matrixWorld.elements.join()} ${camera.projectionMatrix.elements.join()}`;
    if (view === this.view) return false;
    this.view = view;
    const place = new THREE.Vector3();
    /** Pixels, or null behind the camera. */
    const project = (at: THREE.Vector3): [number, number] | null => {
      place.copy(at).project(camera);
      return place.z < 1 ? [((place.x + 1) / 2) * width, ((1 - place.y) / 2) * height] : null;
    };
    const line = (points: readonly GroundPoint[], raised: number | null = null): string =>
      points.flatMap(({ x, z }) => project(new THREE.Vector3(x, LIFT + (raised ?? this.land(x, z)), z))?.map((value) => value.toFixed(1)).join(',') ?? []).join(' ');
    const { stroke, wall } = this.state;
    this.stroke.setAttribute('points', line(stroke));
    this.outline.setAttribute('points', wall ? line(wallLine(wall), this.state.raised) : '');
    const bends = this.pins.filter(({ element }) => element.classList.contains('is-bend')).map(({ at }) => ({ x: at.x, z: at.z }));
    const picked = this.pins.find(({ element }) => element.classList.contains('is-point') && element.classList.contains('is-picked'))?.at;
    this.arms.setAttribute('points', bends.length > 0 && picked ? line([bends[0] as GroundPoint, { x: picked.x, z: picked.z }, ...bends.slice(1)], this.state.raised) : '');
    for (const { element, at } of this.pins) {
      const spot = project(at);
      element.hidden = spot === null || (element.classList.contains('is-add') && ROOM_FOR_ADD * this.metresPerPixel(at) > this.lengthOf(element));
      if (spot) element.style.transform = `translate(${spot[0].toFixed(1)}px, ${spot[1].toFixed(1)}px)`;
    }
    return false;
  }

  private lengthOf(element: HTMLElement): number {
    const { id } = JSON.parse(element.dataset.handle as string) as WallHandle;
    const { wall } = this.state;
    const segment = wall?.path.segments.find((entry) => entry.id === id);
    if (!wall || !segment) return 0;
    const [a, b] = [segment.startAnchorId, segment.endAnchorId].map((anchor) => wall.path.anchors.find((entry) => entry.id === anchor)?.position ?? [0, 0]) as [readonly [number, number], readonly [number, number]];
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
}
