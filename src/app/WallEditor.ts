import * as THREE from 'three/webgpu';
import type { LabStage } from '../engine/LabStage';
import { WallOverlay, type WallHandle } from '../engine/WallOverlay';
import type { WallScene } from '../engine/WallScene';
import {
  addWallPoint, bendWall, carveWalls, changeOpenings, drawTerrace, drawWall, followCrossings, levelWallTop, moveWall, moveWallPoint, nearestOnWall, onTerrace, openWall, pathLine, raiseTerrace, terraceHeight,
  pinCrossing, pointOnWall, raiseWall, removeWallPoint, restoreCrossing, shutCrossing, snapWallPoint, wallCrossesItself, wallLine, withPathLine, WALL_LIMITS,
  type GroundPoint, type PathCrossing, type Terrace, type Wall, type WallLook, type WallPath, type WallSnap
} from '../library/walls/index';
import { crossingWords } from '../ui/crossingWords';
import { WallBar, WALL_TOOLS, type WallAction, type WallPicked, type WallToolState } from '../ui/WallBar';
import { pathAt, tracePath, type DoorPlace } from './pathStroke';
import { crossingsOf, landOf, nextPathId, nextTerraceId, nextWallId, type WallsLook } from './walls';

/** Metres a finger moves before a stroke takes another point. */
const SAMPLE = 0.12;
const FARTHEST = 85;
const TAP_REACH = 7;
const END_CATCH = 18;

export interface WallEditorHost {
  plan(): WallsLook;
  /** The doors of the house among the walls, as far as they are known. */
  doors(): readonly DoorPlace[];
  /** `commit` ends a step that can be undone. */
  change(plan: Pick<WallsLook, 'list' | 'paths' | 'terraces'>, commit: boolean): void;
  /** Places all over the ground the house stands on, or none without a house. */
  site(): readonly GroundPoint[];
  /** How raised ground is held here. */
  held(): Partial<WallLook>;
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

/** Turns strokes, taps and drags on the stage into walls and paths. */
export class WallEditor {
  private readonly canvas: HTMLCanvasElement;
  private readonly overlay: WallOverlay;
  private readonly bar: WallBar;
  private readonly caster = new THREE.Raycaster();
  private readonly land = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly plainMouse: LabStage['controls']['mouseButtons'];
  private readonly plainTouches: LabStage['controls']['touches'];
  private active = false;
  private state: WallToolState = { tool: 'draw', shape: 'freehand', opening: 'arch', profile: 'round', radius: 3, width: 1.6, high: 1.6, snap: true };
  /** The selected wall or path. */
  private wallId: string | null = null;
  private picked: WallHandle | null = null;
  private gesture: Gesture | null = null;
  /** The walls before the running gesture. */
  private base: WallsLook;
  private stroke: readonly GroundPoint[] = [];
  private bad = false;
  /** Shift is held: ends stay where they are drawn. */
  private free = false;

  public constructor(viewport: HTMLElement, private readonly stage: LabStage, private readonly scene: WallScene, private readonly host: WallEditorHost) {
    this.base = host.plan();
    this.canvas = stage.renderer.domElement;
    this.plainMouse = { ...stage.controls.mouseButtons };
    this.plainTouches = { ...stage.controls.touches };
    this.overlay = new WallOverlay(viewport, stage, (handle, event) => this.grab(handle, event), (handle) => handle.kind === 'crossing' && !this.gesture && this.pick(handle));
    this.bar = new WallBar(viewport, { change: (state) => this.use(state), act: (action) => this.act(action) });
    // Before the camera controls hear of it, so that a finger on a wall does not turn the camera too.
    this.canvas.addEventListener('pointerdown', (event) => this.press(event), { capture: true });
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.gesture?.pointerId) return;
      this.free = event.shiftKey;
      this.gesture.move(this.at(event));
    });
    window.addEventListener('pointerup', (event) => this.release(event));
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === this.gesture?.pointerId) this.cancel();
    });
  }

  /** The selected wall, while it exists. */
  public get selected(): string | null {
    return this.active && !this.path() ? this.wall()?.id ?? null : null;
  }

  /** How much of the stage's foot its tools cover, pixels. */
  public get covers(): number {
    return this.bar.covers;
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
    if (!wall && !this.crossing()) this.picked = null;
    else if (wall && this.picked && !this.exists(wall, this.picked)) this.picked = null;
    const all = this.active && this.state.tool === 'path';
    const crossings = all || (this.active && this.path()) ? crossingsOf(this.host.plan()).filter(({ path }) => all || path === this.wallId) : [];
    const land = landOf(this.host.plan());
    this.overlay.land = (x, z) => land.at(x, z);
    this.overlay.set({ stroke: this.stroke, bad: this.bad, wall, handles: this.state.tool === 'edit', crossings, picked: this.picked, raised: this.terrace()?.dimensions.height ?? null });
    if (this.active && !this.gesture) this.bar.render({ ...this.state, width: this.path()?.width ?? this.state.width }, this.shown(wall));
    this.canvas.classList.toggle('is-drawing', this.active && this.draws);
  }

  /** True when the key was one of the editor's. */
  public key(key: string): boolean {
    if (!this.active) return false;
    const tool = WALL_TOOLS[Number(key) - 1]?.id;
    if (tool) this.use({ tool });
    else if (key === 'delete' || key === 'backspace') this.act('delete');
    else if (key === 'escape' && this.gesture) this.cancel();
    else if (key === 'escape' && this.picked?.kind === 'crossing') this.pick(null);
    else if (key === 'escape' && this.wallId) this.select(null);
    else return false;
    return true;
  }

  private get draws(): boolean {
    return this.state.tool === 'draw' || this.state.tool === 'path' || this.state.tool === 'terrace' || this.state.tool === 'carve';
  }

  /** The selected wall, or the line of the selected path, which is shown and bent like one. */
  private wall(): Wall | null {
    const path = this.path();
    return path ? pathLine(path) : this.host.plan().list.find(({ id }) => id === this.wallId) ?? this.terrace();
  }

  private path(): WallPath | null {
    return this.host.plan().paths.find(({ id }) => id === this.wallId) ?? null;
  }

  private terrace(): Terrace | null {
    return this.host.plan().terraces.find(({ id }) => id === this.wallId) ?? null;
  }

  private crossing(): PathCrossing | null {
    const { picked } = this;
    return picked?.kind === 'crossing' ? crossingsOf(this.host.plan()).find(({ id }) => id === picked.id) ?? null : null;
  }

  /** What the bar speaks of. */
  private shown(wall: Wall | null): WallPicked | null {
    const crossing = this.crossing();
    const kind = this.picked?.kind === 'point' || this.picked?.kind === 'opening' ? this.picked.kind : this.path() ? 'path' : this.terrace() ? 'terrace' : 'wall';
    return wall || crossing ? { kind, crossing } : null;
  }

  private exists(wall: Wall, { kind, id }: WallHandle): boolean {
    if (kind === 'point') return wall.path.anchors.some((anchor) => anchor.id === id);
    if (kind === 'crossing') return this.crossing() !== null;
    if (kind === 'opening') return wall.features.some((opening) => opening.id === id);
    return wall.path.segments.some((segment) => segment.id === id);
  }

  private use(state: Partial<WallToolState>): void {
    this.cancel();
    const before = this.state;
    this.state = { ...before, ...state };
    // A circle is no path, and a picked gate belongs to the tool it was picked with.
    if (this.state.tool === 'terrace' && this.state.shape === 'line') this.state = { ...this.state, shape: 'freehand' };
    if (this.state.tool === 'path' && (this.state.shape === 'circle' || this.state.shape === 'square')) this.state = { ...this.state, shape: 'freehand' };
    if (this.state.tool !== before.tool && this.picked?.kind === 'crossing') this.picked = null;
    const terrace = this.terrace();
    if (terrace && state.high !== undefined) {
      this.base = this.host.plan();
      this.replace(raiseTerrace(terrace, state.high - terrace.dimensions.height), true);
    }
    const path = this.path();
    if (path && state.width !== undefined) {
      this.base = this.host.plan();
      this.put({ paths: this.base.paths.map((entry) => (entry === path ? { ...path, width: state.width as number } : entry)) }, true);
    }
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

  private pick(handle: WallHandle | null): void {
    this.picked = handle;
    this.render();
  }

  private act(action: WallAction): void {
    if (this.gesture) return;
    this.base = this.host.plan();
    const crossing = this.crossing();
    if (crossing) {
      this.decide(crossing, action);
      return;
    }
    const wall = this.wall();
    if (!wall) return;
    if (action === 'level' && !this.terrace()) this.replace(levelWallTop(wall), true);
    else if (this.picked?.kind === 'opening') {
      const { id } = this.picked;
      this.replace(changeOpenings(wall, (openings) => openings.filter((opening) => opening.id !== id)), true);
    } else if (this.picked?.kind === 'point' && wall.path.anchors.length > (wall.path.closed ? 3 : 2)) this.replace(removeWallPoint(wall, this.picked.id), true);
    else {
      const others = <T extends { readonly id: string }>(list: readonly T[]): T[] => list.filter(({ id }) => id !== wall.id);
      this.put(this.path() ? { paths: others(this.base.paths) } : this.terrace() ? { terraces: others(this.base.terraces) } : { list: others(this.base.list) }, true);
      this.select(null);
    }
  }

  /** The gates of paths: kept, walled up, or left to the path again. */
  private decide(crossing: PathCrossing, action: WallAction): void {
    const plan = { walls: this.base.list, paths: this.base.paths };
    const next = action === 'keep' ? pinCrossing(plan, crossing)
      : action === 'follow' ? restoreCrossing(plan, crossing)
        : action === 'shut' || (action === 'delete' && crossing.state !== 'shut') ? shutCrossing(plan, crossing) : plan;
    if (next === plan) this.host.say(crossingWords(crossing));
    else this.host.change({ list: next.walls, paths: next.paths, terraces: this.base.terraces }, true);
    this.render();
  }

  /** Changes the walls or the paths of `base`. What was decided about a gate goes where its crossing goes. */
  private put({ list = this.base.list, paths = this.base.paths, terraces = this.base.terraces }: Partial<Pick<WallsLook, 'list' | 'paths' | 'terraces'>>, commit: boolean): void {
    const next = followCrossings({ walls: this.base.list, paths: this.base.paths }, { walls: list, paths });
    this.host.change({ list: next.walls, paths: next.paths, terraces }, commit);
  }

  /** Puts a changed wall, or the changed line of a path, in its place. */
  private replace(wall: Wall, commit: boolean): void {
    const { list, paths, terraces } = this.base;
    if (terraces.some(({ id }) => id === wall.id)) this.put({ terraces: terraces.map((entry) => (entry.id === wall.id ? wall : entry)) }, commit);
    else if (paths.some(({ id }) => id === wall.id)) this.put({ paths: paths.map((path) => (path.id === wall.id && pathLine(path) !== wall ? withPathLine(path, wall) : path)) }, commit);
    else this.put({ list: list.map((entry) => (entry.id === wall.id ? wall : entry)) }, commit);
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
    const { ray } = this.caster;
    const on = (height: number): THREE.Vector3 | null => ray.intersectPlane(this.land.set(this.land.normal, -height), new THREE.Vector3());
    // The edge of raised ground is drawn at its height, and so is whatever lies on it.
    const own = this.state.tool === 'edit' ? this.terrace() : null;
    const top = own ?? [...this.host.plan().terraces].sort((a, b) => b.dimensions.height - a.dimensions.height).find((terrace) => { const place = on(terrace.dimensions.height); return place && onTerrace(terrace, place); });
    const hit = on(top?.dimensions.height ?? 0);
    return hit && Math.hypot(hit.x, hit.z) < FARTHEST ? { x: hit.x, z: hit.z } : null;
  }

  private pixel({ x, z }: GroundPoint): number {
    return this.overlay.metresPerPixel(new THREE.Vector3(x, terraceHeight(this.host.plan().terraces, { x, z }), z));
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
    else if (this.state.tool === 'path') this.begin(event, this.treading(at));
    else if (this.state.tool === 'terrace') this.begin(event, this.terracing(at));
    else if (this.state.tool === 'carve') this.begin(event, this.carving(at));
    else {
      const wall = this.scene.pick(this.pointer(at));
      const trodden = wall || this.state.tool === 'raise' ? null : this.pathUnder(at);
      const hit = wall ?? trodden;
      if (this.state.tool === 'raise' && wall) {
        event.stopImmediatePropagation();
        this.select(wall.id);
        this.begin(event, this.raising(at, wall));
      } else if (hit && hit.id === this.wall()?.id) {
        event.stopImmediatePropagation();
        this.begin(event, this.moving(at));
      } else this.begin(event, { move: () => undefined, end: (to) => distance(at, to) <= TAP_REACH && this.select(hit?.id ?? null) });
    }
  }

  private begin({ pointerId }: PointerEvent, handlers: Pick<Gesture, 'move' | 'end'>): void {
    this.base = this.host.plan();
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
    if (this.host.plan() !== this.base) this.host.change(this.base, true);
    this.render();
  }

  /** Ends of other walls draw a stroke's ends to them. */
  private caught(point: GroundPoint): GroundPoint {
    let best = point;
    let nearest = Math.max(0.3, END_CATCH * this.pixel(point));
    for (const { path } of this.base.list) {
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
    this.stroke = this.state.tool !== 'carve' && this.state.shape !== 'freehand' && this.stroke.length > 0 ? [this.stroke[0] as GroundPoint, point] : [...this.stroke, point];
    return true;
  }

  private drawing(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    const { shape } = this.state;
    const closedShape = shape === 'circle' || shape === 'square';
    this.base = this.host.plan();
    const start = this.ground(from);
    this.stroke = start ? [closedShape ? start : this.caught(start)] : [];
    const id = nextWallId(this.base.list);
    let wall: Wall | null = null;
    const trace = (): void => {
      const line = [...this.stroke];
      if (!closedShape && line.length > 1) line[line.length - 1] = this.caught(line.at(-1) as GroundPoint);
      wall = drawWall(line, { id, shape, seed: this.base.list.length + 1, look: this.base.next });
      this.bad = wall !== null && wallCrossesItself(wall);
    };
    return {
      move: (at) => {
        if (!this.extend(at)) return;
        trace();
        if (wall && !this.bad) this.put({ list: [...this.base.list, wall] }, false);
        this.render();
      },
      end: () => {
        if (wall && !wallCrossesItself(wall)) {
          this.put({ list: [...this.base.list, wall] }, true);
          this.select(id);
          return;
        }
        if (this.host.plan() !== this.base) this.host.change(this.base, true);
        this.host.say(wall ? 'A wall cannot cross itself.' : 'Drag on the ground to draw a wall.');
      }
    };
  }

  /** Raised ground rises while its edge is drawn. A tap picks one that is there. */
  private terracing(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    const shape = this.state.shape === 'circle' || this.state.shape === 'square' ? this.state.shape : 'freehand';
    this.base = this.host.plan();
    const { terraces } = this.base;
    const start = this.ground(from);
    this.stroke = start ? [start] : [];
    // On raised ground it stands on that.
    const height = Math.min(WALL_LIMITS.height[1], this.state.high + (start ? terraceHeight(terraces, start) : 0));
    const id = nextTerraceId(terraces);
    let made: Terrace | null = null;
    // An edge ends where it began, and is no tap for that.
    let drawn = false;
    const refusal = (): string | null => {
      if (!made) return 'Drag round the ground that should rise.';
      if (wallCrossesItself(made)) return 'The edge cannot cross itself.';
      const inside = this.host.site().filter((place) => onTerrace(made!, place)).length;
      return inside === 0 || inside === this.host.site().length ? null : 'The house needs level ground: draw round all of it, or beside it.';
    };
    return {
      move: (at) => {
        drawn ||= distance(from, at) > TAP_REACH;
        if (!drawn || !this.extend(at)) return;
        made = drawTerrace(this.stroke, { id, shape, seed: terraces.length + 1, height, look: this.host.held() });
        this.bad = made !== null && wallCrossesItself(made);
        this.render();
      },
      end: (at) => {
        if (!drawn) {
          const hit = this.scene.pick(this.pointer(at));
          const tapped = terraces.find((terrace) => terrace.id === hit?.id) ?? (start && [...terraces].sort((a, b) => b.dimensions.height - a.dimensions.height).find((terrace) => onTerrace(terrace, start)));
          this.select(tapped?.id ?? null);
          return;
        }
        const reason = refusal();
        if (reason || !made) {
          this.host.say(reason ?? '');
          return;
        }
        this.put({ terraces: [...terraces, made] }, true);
        this.select(id);
      }
    };
  }

  private pathUnder(at: Pointer): WallPath | null {
    const point = this.ground(at);
    return point && pathAt(this.host.plan().paths, point, TAP_REACH * this.pixel(point));
  }

  /** A path and the gates it cuts, while it is drawn. A tap picks one that is there. */
  private treading(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    const { shape, width } = this.state;
    this.base = this.host.plan();
    const { paths } = this.base;
    const start = this.ground(from);
    this.stroke = [];
    const drawn: GroundPoint[] = start ? [start] : [];
    const id = nextPathId(paths);
    let path: WallPath | null = null;
    const trace = (at: Pointer): void => {
      const point = this.ground(at);
      const last = drawn.at(-1);
      if (!point || distance(from, at) <= TAP_REACH || (last && between(last, point) < SAMPLE)) return;
      if (shape === 'line') drawn.splice(1, drawn.length, point);
      else drawn.push(point);
      const reach = this.state.snap && !this.free ? Math.max(0.6, END_CATCH * this.pixel(point)) : 0;
      path = tracePath(drawn, { id, shape, width, doors: this.host.doors(), others: paths, reach });
      this.stroke = path ? wallLine(pathLine(path)) : drawn;
      if (path) this.put({ paths: [...paths, path] }, false);
      this.render();
    };
    return {
      move: trace,
      end: (at) => {
        if (path) {
          this.put({ paths: [...paths, path] }, true);
          this.select(id);
          const refused = crossingsOf(this.host.plan()).find((one) => one.path === id && one.state === 'refused');
          if (refused) this.host.say(crossingWords(refused));
        } else if (distance(from, at) <= TAP_REACH) this.select(this.pathUnder(at)?.id ?? null);
        else this.host.say('Drag on the ground to draw a path.');
      }
    };
  }

  private carving(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    const { opening: kind, profile } = this.state;
    const look = { kind, profile };
    const start = this.ground(from);
    this.stroke = start ? [start] : [];
    this.base = this.host.plan();
    const { list } = this.base;
    let carved = list;
    return {
      move: (at) => {
        if (distance(from, at) <= TAP_REACH || !this.extend(at)) return;
        carved = carveWalls(list, this.stroke, look);
        this.put({ list: carved }, false);
        this.render();
      },
      end: (at) => {
        const hit = distance(from, at) <= TAP_REACH ? this.scene.pick(this.pointer(at)) : null;
        const tapped = list.find(({ id }) => id === hit?.id);
        if (hit && tapped) carved = list.map((wall) => (wall === tapped ? openWall(wall, hit.point, { kind, profile }) : wall));
        this.put({ list: carved }, true);
        if (carved === list) this.host.say('Tap a wall, or draw a line across it.');
        else this.select((hit && tapped ? hit.id : carved.find((wall, index) => wall !== list[index])?.id) ?? null);
      }
    };
  }

  private raising(from: Pointer, { id, point }: { readonly id: string; readonly point: THREE.Vector3 }): Pick<Gesture, 'move' | 'end'> {
    this.base = this.host.plan();
    const terrace = this.base.terraces.find((entry) => entry.id === id);
    const wall = terrace ?? this.base.list.find((entry) => entry.id === id) as Wall;
    const scale = this.overlay.metresPerPixel(point);
    const follow = (at: Pointer, commit: boolean): void => {
      const metres = Math.round((from.y - at.y) * scale * 20) / 20;
      this.replace(metres === 0 ? wall : terrace ? raiseTerrace(terrace, metres) : raiseWall(wall, point, metres, { radius: this.state.radius }), commit);
    };
    return { move: (at) => follow(at, false), end: (at) => follow(at, true) };
  }

  private moving(from: Pointer): Pick<Gesture, 'move' | 'end'> {
    this.base = this.host.plan();
    const wall = this.wall() as Wall;
    const start = this.ground(from);
    let moved = wall;
    return {
      move: (at) => {
        const point = this.ground(at);
        if (!start || !point || distance(from, at) <= TAP_REACH) return;
        moved = moveWall(wall, point.x - start.x, point.z - start.z);
        this.replace(moved, false);
      },
      end: () => this.replace(moved, true)
    };
  }

  private grab(handle: WallHandle, event: PointerEvent): void {
    if (this.gesture) return;
    if (handle.kind === 'crossing') {
      this.pick(handle);
      return;
    }
    let wall = this.wall();
    if (!wall) return;
    this.begin(event, { move: () => undefined, end: () => undefined });
    const { base } = this;
    const trodden = base.paths.some(({ id }) => id === wall?.id);
    const others = trodden ? base.paths.map(pathLine) : base.list;
    let item = handle;
    if (handle.kind === 'add') {
      const known = new Set(wall.path.anchors.map(({ id }) => id));
      wall = addWallPoint(wall, pointOnWall(wall, { segmentId: handle.id, arcFraction: 0.5 }));
      item = { kind: 'point', id: wall.path.anchors.find(({ id }) => !known.has(id))?.id ?? '' };
      this.replace(wall, false);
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
      snap = snapWallPoint(start, item.id, point, { others, metresPerPixel: this.pixel(point), held: snap });
      // The loop closes when the finger lets go; until then the point only sits on the other end.
      return moveWallPoint(start, item.id, point, snap && { ...snap, closesLoop: false });
    };
    this.gesture = {
      pointerId: event.pointerId,
      move: (at) => {
        const point = this.ground(at);
        if (!point || (changed === start && distance(from, at) <= TAP_REACH / 2)) return;
        changed = drag(point);
        this.bad = !trodden && wallCrossesItself(changed);
        this.replace(changed, false);
      },
      end: () => {
        if (!trodden && wallCrossesItself(changed)) {
          this.host.change(base, true);
          this.host.say('A wall cannot cross itself.');
          return;
        }
        const last: WallSnap | null = snap;
        if (item.kind === 'point' && (last as WallSnap | null)?.closesLoop) changed = moveWallPoint(start, item.id, { x: 0, z: 0 }, last);
        this.replace(changed, true);
      }
    };
    this.render();
  }
}
