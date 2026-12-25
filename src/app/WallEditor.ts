import * as THREE from 'three/webgpu';
import type { LabStage } from '../engine/LabStage';
import { WallOverlay, type WallHandle } from '../engine/WallOverlay';
import type { WallScene } from '../engine/WallScene';
import {
  addWallPoint, bendWall, carveWalls, changeOpenings, drawWall, levelWallTop, moveWall, moveWallPoint, nearestOnWall, openWall, pointOnWall,
  raiseWall, removeWallPoint, snapWallPoint, wallCrossesItself, type GroundPoint, type Wall, type WallLook, type WallSnap
} from '../library/walls/index';
import { WallBar, WALL_TOOLS, type WallToolState } from '../ui/WallBar';
import { nextWallId } from './walls';

/** Metres a finger moves before a stroke takes another point. */
const SAMPLE = 0.12;
const FARTHEST = 85;
const TAP_REACH = 7;
const END_CATCH = 18;

export interface WallEditorHost {
  walls(): readonly Wall[];
  next(): WallLook;
  /** `commit` ends a step that can be undone. */
  change(walls: readonly Wall[], commit: boolean): void;
  /** Another wall is selected, or none. */
  select(): void;
  say(message: string): void;
}

interface Pointer {
  readonly x: number;
  readonly y: number;
}

/** What a finger is doing. It gets every move until it lets go. */
interface Gesture {
  readonly pointerId: number;
  move(at: Pointer): void;
  end(at: Pointer): unknown;
}

const distance = (a: Pointer, b: Pointer): number => Math.hypot(a.x - b.x, a.y - b.y);
const between = (a: GroundPoint, b: GroundPoint): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Turns strokes, taps and drags on the stage into walls. */
export class WallEditor {
  private readonly canvas: HTMLCanvasElement;
  private readonly overlay: WallOverlay;
  private readonly bar: WallBar;
  private readonly caster = new THREE.Raycaster();
  private readonly land = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly plainMouse: LabStage['controls']['mouseButtons'];
  private readonly plainTouches: LabStage['controls']['touches'];
  private active = false;
  private state: WallToolState = { tool: 'draw', shape: 'freehand', opening: 'arch', profile: 'round', radius: 3 };
  private wallId: string | null = null;
  private picked: WallHandle | null = null;
  private gesture: Gesture | null = null;
  /** The walls before the running gesture. */
  private base: readonly Wall[] = [];
  private stroke: readonly GroundPoint[] = [];
  private bad = false;

  public constructor(viewport: HTMLElement, private readonly stage: LabStage, private readonly scene: WallScene, private readonly host: WallEditorHost) {
    this.canvas = stage.renderer.domElement;
    this.plainMouse = { ...stage.controls.mouseButtons };
    this.plainTouches = { ...stage.controls.touches };
    this.overlay = new WallOverlay(viewport, stage, (handle, event) => this.grab(handle, event));
    this.bar = new WallBar(viewport, { change: (state) => this.use(state), act: (action) => this.act(action) });
    // Before the camera controls hear of it, so that a finger on a wall does not turn the camera too.
    this.canvas.addEventListener('pointerdown', (event) => this.press(event), { capture: true });
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.gesture?.pointerId) this.gesture.move(this.at(event));
    });
    window.addEventListener('pointerup', (event) => this.release(event));
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === this.gesture?.pointerId) this.cancel();
    });
  }

  /** The selected wall, while it exists. */
  public get selected(): string | null {
    return this.active ? this.wall()?.id ?? null : null;
  }

  public setActive(active: boolean): void {
    if (active === this.active) return;
    if (!active) this.cancel();
    this.active = active;
    this.bar.setVisible(active);
    this.steer();
    this.render();
  }

  /** Redraws tools and handles for the walls as they are now. */
  public render(): void {
    const wall = this.active ? this.wall() : null;
    if (!wall) this.picked = null;
    else if (this.picked && !this.exists(wall, this.picked)) this.picked = null;
    this.overlay.set({ stroke: this.stroke, bad: this.bad, wall, handles: this.state.tool === 'edit', picked: this.picked });
    if (this.active && !this.gesture) this.bar.render(this.state, wall ? (this.picked?.kind === 'point' || this.picked?.kind === 'opening' ? this.picked.kind : 'wall') : null);
    this.canvas.classList.toggle('is-drawing', this.active && this.draws);
  }

  /** True when the key was one of the editor's. */
  public key(key: string): boolean {
    if (!this.active) return false;
    const tool = WALL_TOOLS[Number(key) - 1]?.id;
    if (tool) this.use({ tool });
    else if (key === 'delete' || key === 'backspace') this.act('delete');
    else if (key === 'escape' && this.gesture) this.cancel();
    else if (key === 'escape' && this.wallId) this.select(null);
    else return false;
    return true;
  }

  private get draws(): boolean {
    return this.state.tool === 'draw' || this.state.tool === 'carve';
  }

  private wall(): Wall | null {
    return this.host.walls().find(({ id }) => id === this.wallId) ?? null;
  }

  private exists(wall: Wall, { kind, id }: WallHandle): boolean {
    if (kind === 'point') return wall.path.anchors.some((anchor) => anchor.id === id);
    if (kind === 'opening') return wall.features.some((opening) => opening.id === id);
    return wall.path.segments.some((segment) => segment.id === id);
  }

  private use(state: Partial<WallToolState>): void {
    this.cancel();
    this.state = { ...this.state, ...state };
    this.steer();
    this.render();
  }

  private select(id: string | null): void {
    this.wallId = id;
    this.picked = null;
    this.host.select();
    this.render();
  }

  /** While drawing, one finger belongs to the wall and the right button or a second finger to the camera. */
  private steer(): void {
    const { controls } = this.stage;
    if (this.active && this.draws) {
      controls.mouseButtons = { MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
      controls.touches = { TWO: THREE.TOUCH.DOLLY_ROTATE };
    } else {
      controls.mouseButtons = { ...this.plainMouse };
      controls.touches = { ...this.plainTouches };
    }
  }

  private act(action: 'delete' | 'level'): void {
    const wall = this.wall();
    if (!wall || this.gesture) return;
    if (action === 'level') this.replace(levelWallTop(wall), true);
    else if (this.picked?.kind === 'opening') {
      const { id } = this.picked;
      this.replace(changeOpenings(wall, (openings) => openings.filter((opening) => opening.id !== id)), true);
    } else if (this.picked?.kind === 'point' && wall.path.anchors.length > (wall.path.closed ? 3 : 2)) this.replace(removeWallPoint(wall, this.picked.id), true);
    else {
      this.host.change(this.host.walls().filter(({ id }) => id !== wall.id), true);
      this.select(null);
    }
  }

  private replace(wall: Wall, commit: boolean, walls = this.host.walls()): void {
    this.host.change(walls.map((entry) => (entry.id === wall.id ? wall : entry)), commit);
  }

  private at({ clientX, clientY }: PointerEvent): Pointer {
    const { left, top } = this.canvas.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  }

  private pointer({ x, y }: Pointer): THREE.Vector2 {
    return new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2);
  }

  /** Where a pointer meets the land, or null in the sky and far away. */
  private ground(at: Pointer): GroundPoint | null {
    this.caster.setFromCamera(this.pointer(at), this.stage.camera);
    const hit = this.caster.ray.intersectPlane(this.land, new THREE.Vector3());
    return hit && Math.hypot(hit.x, hit.z) < FARTHEST ? { x: hit.x, z: hit.z } : null;
  }

  private pixel({ x, z }: GroundPoint): number {
    return this.overlay.metresPerPixel(new THREE.Vector3(x, 0, z));
  }

  private press(event: PointerEvent): void {
    if (!this.active || event.button !== 0) return;
    if (this.gesture) {
      // A second finger means the camera, not a longer wall.
      if (this.draws) this.cancel();
      else event.stopImmediatePropagation();
      return;
    }
    const at = this.at(event);
    if (this.state.tool === 'draw') this.begin(event, this.drawing(at));
    else if (this.state.tool === 'carve') this.begin(event, this.carving(at));
    else {
      const hit = this.scene.pick(this.pointer(at));
      if (this.state.tool === 'raise' && hit) {
        event.stopImmediatePropagation();
        this.select(hit.id);
        this.begin(event, this.raising(at, hit));
      } else if (hit && hit.id === this.selected) {
        event.stopImmediatePropagation();
        this.begin(event, this.moving(at));
      } else this.begin(event, { move: () => undefined, end: (to) => distance(at, to) <= TAP_REACH && this.select(hit?.id ?? null) });
    }
  }

  private begin({ pointerId }: PointerEvent, handlers: Pick<Gesture, 'move' | 'end'>): void {
    this.base = this.host.walls();
    this.gesture = { pointerId, ...handlers };
    this.render();
  }

  private release(event: PointerEvent): void {
    const { gesture } = this;
    if (event.pointerId !== gesture?.pointerId) return;
    this.gesture = null;
    this.stroke = [];
    this.bad = false;
    gesture.end(this.at(event));
    this.render();
  }

  private cancel(): void {
    if (!this.gesture) return;
    this.gesture = null;
    this.stroke = [];
    this.bad = false;
    if (this.host.walls() !== this.base) this.host.change(this.base, true);
    this.render();
  }

  /** Ends of other walls draw a stroke's ends to them. */
  private caught(point: GroundPoint): GroundPoint {
    let best = point;
    let nearest = Math.max(0.3, END_CATCH * this.pixel(point));
    for (const { path } of this.base) {
      if (path.closed) continue;
      for (const anchor of [path.anchors[0], path.anchors.at(-1)]) {
        const end = { x: anchor?.position[0] ?? 0, z: anchor?.position[1] ?? 0 };
        if (between(end, point) >= nearest) continue;
        nearest = between(end, point);
        best = end;
      }
    }
    return best;
  }

  private extend(at: Pointer): boolean {
    const point = this.ground(at);
    const last = this.stroke.at(-1);
    if (!point || (last && between(last, point) < SAMPLE)) return false;
    this.stroke = this.state.tool === 'draw' && this.state.shape !== 'freehand' && this.stroke.length > 0 ? [this.stroke[0] as GroundPoint, point] : [...this.stroke, point];
    return true;
  }

  private drawing(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    const { shape } = this.state;
    this.base = this.host.walls();
    const start = this.ground(from);
    this.stroke = start ? [shape === 'circle' ? start : this.caught(start)] : [];
    const id = nextWallId(this.base);
    let wall: Wall | null = null;
    const trace = (): void => {
      const line = [...this.stroke];
      if (shape !== 'circle' && line.length > 1) line[line.length - 1] = this.caught(line.at(-1) as GroundPoint);
      wall = drawWall(line, { id, shape, seed: this.base.length + 1, look: this.host.next() });
      this.bad = wall !== null && wallCrossesItself(wall);
    };
    return {
      move: (at) => {
        if (!this.extend(at)) return;
        trace();
        if (wall && !this.bad) this.host.change([...this.base, wall], false);
        this.render();
      },
      end: () => {
        if (wall && !wallCrossesItself(wall)) {
          this.host.change([...this.base, wall], true);
          this.select(id);
          return;
        }
        if (this.host.walls() !== this.base) this.host.change(this.base, true);
        this.host.say(wall ? 'A wall cannot cross itself.' : 'Drag on the ground to draw a wall.');
      }
    };
  }

  private carving(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    const { opening: kind, profile } = this.state;
    const look = { kind, profile };
    const start = this.ground(from);
    this.stroke = start ? [start] : [];
    this.base = this.host.walls();
    let carved = this.base;
    return {
      move: (at) => {
        if (distance(from, at) <= TAP_REACH || !this.extend(at)) return;
        carved = carveWalls(this.base, this.stroke, look);
        this.host.change(carved, false);
        this.render();
      },
      end: (at) => {
        const hit = distance(from, at) <= TAP_REACH ? this.scene.pick(this.pointer(at)) : null;
        const tapped = this.base.find(({ id }) => id === hit?.id);
        if (hit && tapped) carved = this.base.map((wall) => (wall === tapped ? openWall(wall, hit.point, { kind, profile }) : wall));
        this.host.change(carved, true);
        if (carved === this.base) this.host.say('Tap a wall, or draw a line across it.');
        else this.select((hit && tapped ? hit.id : carved.find((wall, index) => wall !== this.base[index])?.id) ?? null);
      }
    };
  }

  private raising(from: Pointer, { id, point }: { readonly id: string; readonly point: THREE.Vector3 }): Pick<Gesture, 'move' | 'end'> {
    this.base = this.host.walls();
    const wall = this.base.find((entry) => entry.id === id) as Wall;
    const scale = this.overlay.metresPerPixel(point);
    const follow = (at: Pointer, commit: boolean): void => {
      const metres = Math.round((from.y - at.y) * scale * 20) / 20;
      this.replace(metres === 0 ? wall : raiseWall(wall, point, metres, { radius: this.state.radius }), commit, this.base);
    };
    return { move: (at) => follow(at, false), end: (at) => follow(at, true) };
  }

  private moving(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    this.base = this.host.walls();
    const wall = this.wall() as Wall;
    const start = this.ground(from);
    let moved = wall;
    return {
      move: (at) => {
        const point = this.ground(at);
        if (!start || !point || distance(from, at) <= TAP_REACH) return;
        moved = moveWall(wall, point.x - start.x, point.z - start.z);
        this.replace(moved, false, this.base);
      },
      end: () => this.replace(moved, true, this.base)
    };
  }

  private grab(handle: WallHandle, event: PointerEvent): void {
    let wall = this.wall();
    if (!wall || this.gesture) return;
    this.begin(event, { move: () => undefined, end: () => undefined });
    const { base } = this;
    let item = handle;
    if (handle.kind === 'add') {
      const known = new Set(wall.path.anchors.map(({ id }) => id));
      wall = addWallPoint(wall, pointOnWall(wall, { segmentId: handle.id, arcFraction: 0.5 }));
      item = { kind: 'point', id: wall.path.anchors.find(({ id }) => !known.has(id))?.id ?? '' };
      this.replace(wall, false, base);
    }
    if (item.kind !== 'bend') this.picked = item;
    const from = this.at(event);
    const start = wall;
    let changed = wall;
    let snap: WallSnap | null = null;
    const drag = (point: GroundPoint): Wall => {
      if (item.kind === 'opening') {
        const { spot } = nearestOnWall(start, point);
        return changeOpenings(start, (openings) => openings.map((opening) => (opening.id === item.id ? { ...opening, ...spot } : opening)));
      }
      if (item.kind === 'bend') {
        const segment = start.path.segments.find(({ id }) => id === item.id);
        const anchor = start.path.anchors.find(({ id }) => id === (item.end === 'start' ? segment?.startAnchorId : segment?.endAnchorId));
        return bendWall(start, item.id, item.end, { x: point.x - (anchor?.position[0] ?? 0), z: point.z - (anchor?.position[1] ?? 0) });
      }
      snap = snapWallPoint(start, item.id, point, { others: base, metresPerPixel: this.pixel(point), held: snap });
      // The loop closes when the finger lets go; until then the point only sits on the other end.
      return moveWallPoint(start, item.id, point, snap && { ...snap, closesLoop: false });
    };
    this.gesture = {
      pointerId: event.pointerId,
      move: (at) => {
        const point = this.ground(at);
        if (!point || (changed === start && distance(from, at) <= TAP_REACH / 2)) return;
        changed = drag(point);
        this.bad = wallCrossesItself(changed);
        this.replace(changed, false, base);
      },
      end: () => {
        if (wallCrossesItself(changed)) {
          this.host.change(base, true);
          this.host.say('A wall cannot cross itself.');
          return;
        }
        const last: WallSnap | null = snap;
        if (item.kind === 'point' && (last as WallSnap | null)?.closesLoop) changed = moveWallPoint(start, item.id, { x: 0, z: 0 }, last);
        this.replace(changed, true, base);
      }
    };
    this.render();
  }
}
