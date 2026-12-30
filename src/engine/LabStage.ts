import { LightingDisplay } from './lighting/LightingDisplay';
import { forcedGL, lighting } from './lighting/LightingPolicy';
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SceneLook } from '../app/Project';
import { LAB, type Palette } from '../config/labConfig';
import { HOUSE_SHADOW_LAYER, HOUSE_WEATHER, houseLook } from '../library/three/index';
import { CameraRig } from './CameraRig';
import { FrameGovernor } from './FrameGovernor';
import { Groves } from './Groves';
import { Woodland } from './Woodland';
import { Grass } from './Grass';
import { Ground } from './Ground';
import { createScaleFigure } from './ScaleFigure';
import { Sky } from './Sky';
import { Snowfall } from './Snowfall';
import type { StageStats, ViewInsets } from './view';

interface GPUDeviceLike {
  readonly queue: { onSubmittedWorkDone(): Promise<void> };
}

const FIELD_OF_VIEW = 40;
/** Trodden earth: what splashes on a wall, whatever grows round it. */
const EARTH = new THREE.Color(0.19, 0.13, 0.075);
const NIGHT_MEADOW = new THREE.Color('#2f3747');
/** Frames drawn after the last change, for textures and pipelines that arrive late. */
const SETTLE_FRAMES = lighting.settleFrames;
/** Frames that draw the shadows again after a change: one more than needed, for what arrives a frame late. */
const SHADOW_FRAMES = 2;
/** Eyes that are open wider than this look into a room. */
const INDOORS = 1.05;
const STATS_EVERY_MS = 500;
const TURN_SPEED = 0.9;
const COARSE = window.matchMedia('(pointer: coarse)').matches;

/** Called before every frame; true keeps the frames coming. */
export type FrameTask = (seconds: number) => boolean;

/** The renderer, the land and the light. What stands on it is somebody else's concern. */
export class LabStage {
  public readonly lightStats = { published: 0, discarded: 0, failures: 0, active: 0, bytes: 0, peakPublishMs: 0 };
  public readonly relight = new Set<() => void>();
  public readonly lightJobs = new Set<() => void>();
  public readonly display = new LightingDisplay(this);
  public get bake() { return this.display.state.bake; }
  public readonly scene = new THREE.Scene();
  public readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.12, 900);
  public readonly controls: OrbitControls;
  public readonly rig: CameraRig;
  public readonly ground: Ground;
  private readonly woodland = new Woodland();
  private readonly groves = new Groves();
  private standalone = false;
  public readonly grass = new Grass();
  public readonly figure = createScaleFigure();
  public readonly snowfall = new Snowfall();
  /** Nothing moves by itself: for pictures, and for those who asked their system for less motion. */
  public still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  public readonly tasks = new Set<FrameTask>();
  /** Called before each frame is drawn. */
  public readonly beforeDrawing = new Set<(camera: THREE.PerspectiveCamera) => void>();

  private readonly observer: ResizeObserver;
  private readonly sky: Sky;
  private readonly sun = new THREE.DirectionalLight('#ffffff', 3);
  private readonly sunFrom = new THREE.Vector3(0, 1, 0);
  private readonly governor = new FrameGovernor({ slowMs: 27, smoothMs: 15, pauseMs: 220, samples: 24, step: 0.84, smallest: 0.5, retryMs: 6000 });
  private readonly pixelRatio = Math.min(window.devicePixelRatio, COARSE ? 1.75 : 2);
  private insets: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private turn: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  private drawn = 0;
  private shadowFrames = SETTLE_FRAMES;
  private scale = 0;
  private wanted = SETTLE_FRAMES;
  private last = 0;
  private statsAt = 0;
  private frames = 0;
  private size = { width: 0, height: 0 };
  private reach = 0;
  private shownLook: SceneLook | null = null;
  private palette: Palette | null = null;
  private reachAt = new THREE.Vector3();
  private exposure = 1;
  private adapted = 1;
  private onStats: ((stats: StageStats) => void) | null = null;

  private constructor(private readonly host: HTMLElement, public readonly renderer: THREE.WebGPURenderer) {
    const canvas = renderer.domElement;
    canvas.className = 'lab-canvas';
    host.prepend(canvas);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.ground = new Ground(() => this.invalidate());
    this.sky = new Sky(this.scene);
    this.beforeDrawing.add((camera) => this.grass.update(camera));
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.mapSize.setScalar(COARSE ? 1536 : 3072);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.camera.layers.enable(HOUSE_SHADOW_LAYER);
    this.scene.add(this.sun, this.sun.target, this.ground.mesh, this.grass.object, this.woodland.mesh, this.groves.mesh, this.figure, this.snowfall.object);
    this.tasks.add((seconds) => this.snowfall.update(this.still ? 0 : seconds) && !this.still);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.497;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 260;
    this.controls.autoRotateSpeed = TURN_SPEED;
    this.controls.addEventListener('change', () => this.look());
    // Forward wheel events over stage handles/overlays (not scrollable panels/bars) so scroll-to-zoom never goes dead.
    host.addEventListener('wheel', (event) => {
      if (event.target === canvas || !this.controls.enabled) return;
      if (event.target instanceof Element && event.target.closest('.sheet, .popover, .dialog, .paint-bar, .wall-bar, .quick-bar, .compare-bar, .topbar')) return;
      event.preventDefault();
      canvas.dispatchEvent(new WheelEvent('wheel', {
        deltaX: event.deltaX, deltaY: event.deltaY, deltaZ: event.deltaZ, deltaMode: event.deltaMode,
        clientX: event.clientX, clientY: event.clientY, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey,
        bubbles: false, cancelable: true
      }));
    }, { passive: false });
    this.rig = new CameraRig(this.camera, this.controls, () => this.look());
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    renderer.setAnimationLoop((time: number) => this.frame(time));
  }

  /** Throws when the browser can draw neither with WebGPU nor with WebGL 2. */
  public static async open(host: HTMLElement, recover = false): Promise<LabStage> {
    const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: forcedGL || recover, powerPreference: 'high-performance' });
    await renderer.init();
    return new LabStage(host, renderer);
  }

  public get turntable(): boolean {
    return this.controls.autoRotate;
  }

  public set turntable(on: boolean) {
    this.controls.autoRotate = on;
    this.invalidate();
  }

  /** Ask for new frames after anything visible changed. */
  public lightingRevision = 0;

  public invalidate(): void {
    this.lightingRevision++;
    this.wanted = SETTLE_FRAMES;
    this.shadowFrames = SHADOW_FRAMES;
  }

  /** Ask for new frames after only the camera moved: the shadows stay as they are. */
  public look(): void {
    this.wanted = Math.max(this.wanted, SETTLE_FRAMES);
  }

  public onStatsChange(callback: (stats: StageStats) => void): void {
    this.onStats = callback;
  }

  public setStandalone(standalone: boolean): void {
    this.standalone = standalone;
    const look = this.shownLook;
    if (!look) return;
    const meadow = standalone && look.look === 'drusniel' && look.ground === 'grass' && look.blades > 0;
    this.woodland.setLook(meadow, look.snow, this.reach, this.palette);
    this.groves.setLook(meadow, look.snow, this.woodland.mesh.scale.x, this.palette, this.sunFrom, look.dusk);
    if (standalone) this.display.setDof(meadow && this.adapted <= INDOORS);
  }

  public setLook(look: SceneLook, palette: Palette | null = null): void {
    this.lightingRevision++;
    const time = LAB.times[look.time];
    const height = THREE.MathUtils.degToRad(look.sun);
    const turn = THREE.MathUtils.degToRad(look.turn);
    this.sunFrom.set(Math.sin(turn) * Math.cos(height), Math.sin(height), Math.cos(turn) * Math.cos(height));
    this.sun.color.set(time.sunColor);
    this.sun.intensity = time.sunPower * look.power;
    this.shownLook = look;
    this.palette = palette;
    this.setStandalone(this.standalone);
    this.sky.set(look.time, this.sunFrom, look.fog, this.reach || 16, palette);
    this.exposure = time.exposure * look.exposure;
    this.renderer.toneMappingExposure = this.exposure * this.adapted;
    // Eyes lose green by night: a meadow goes the way of the sky over it.
    const meadow = palette && look.time === 'night' ? { ...palette, grass: palette.grass.map((green) => `#${new THREE.Color(green).lerp(NIGHT_MEADOW, 0.62).getHexString()}`) as [string, string] } : palette;
    this.ground.setLook(look.ground, look.snow, look.wet, meadow);
    this.grass.setLook(LAB.grounds[look.ground].blades ? look.blades : 0, look.snow, meadow);
    this.grass.setSun(this.sunFrom);
    this.grass.setDusk(look.dusk);
    if (palette) for (const [name, color] of Object.entries(palette.paint)) HOUSE_WEATHER.paints[name as keyof Palette['paint']].value.set(color);
    HOUSE_WEATHER.set({ ...houseLook(look.look), paint: palette ? 0.88 : 0, dusk: look.dusk, snow: look.snow, wet: look.wet, moss: look.moss, grime: look.grime, wear: look.wear, soil: look.ground === 'cobble' ? 0.45 : 1 });
    HOUSE_WEATHER.soilColor.value.set(LAB.grounds[look.ground].color).lerp(EARTH, 0.72);
    this.snowfall.set(this.adapted > INDOORS ? 0 : look.flakes);
    this.figure.visible = look.figure;
    if (look.figure) this.figure.ensure(this.renderer, () => this.invalidate());
    for (const refresh of this.relight) refresh();
    this.aimShadow();
  }

  public get weather(): { readonly snow: number; readonly wet: number; readonly dusk: number } {
    return { snow: this.shownLook?.snow ?? 0, wet: this.shownLook?.wet ?? 0, dusk: this.shownLook?.dusk ?? 0 };
  }

  /** Where the sun stands, for what it does indoors. */
  public get sunlight(): { readonly from: THREE.Vector3; readonly color: THREE.Color; readonly power: number; readonly daylight: THREE.Color; readonly rays: number } {
    return {
      daylight: this.sky.daylight, from: this.sunFrom, color: this.sun.color, power: this.sun.intensity, rays: this.shownLook?.rays ?? 0 };
  }

  /** How much is seen at once, in degrees from top to bottom: more on foot than from afar. */
  public set fieldOfView(degrees: number | null) {
    this.camera.fov = degrees ?? FIELD_OF_VIEW;
    this.camera.updateProjectionMatrix();
    this.look();
  }

  /** Eyes open wider in the dark: 1 is outdoors. */
  public adapt(share: number): void {
    this.adapted = share;
    // It does not snow under a roof.
    this.snowfall.set(share > INDOORS ? 0 : this.shownLook?.flakes ?? 0);
    this.renderer.toneMappingExposure = this.exposure * share;
    if (this.standalone) this.setStandalone(true);
    this.look();
  }

  /** Shadows are sharpest when they cover no more than the scene. */
  public coverWithShadow(centre: THREE.Vector3, radius: number): void {
    this.reach = radius;
    this.setStandalone(this.standalone);
    this.reachAt.copy(centre);
    if (this.shownLook) this.sky.set(this.shownLook.time, this.sunFrom, this.shownLook.fog, radius, this.palette);
    this.aimShadow();
  }

  public setInsets(insets: ViewInsets): void {
    this.insets = insets;
    this.offsetView();
  }

  /** Where to stand to see a box whole, from a bearing, in what the panels leave free. */
  /** With `ground` the land between its feet has to be in sight as well, not only what rises from it. */
  public viewOf(box: THREE.Box3, bearing = 0.62, lift = 0.24, ground = false): { position: [number, number, number]; target: [number, number, number] } {
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const free = this.free();
    const tall = Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW) / 2);
    const across = Math.hypot(size.x * Math.cos(bearing), size.z * Math.sin(bearing)) / 2;
    const deep = Math.hypot(size.x * Math.sin(bearing), size.z * Math.cos(bearing)) / 2;
    const distance = Math.max(
      ((ground ? size.y * Math.cos(lift) + 2 * deep * Math.sin(lift) : size.y) / 2 / tall) * (this.size.height / free.height),
      (across / tall) * (this.size.height / free.width)
    ) * (ground ? 1.06 : 1.24) + deep;
    const target: [number, number, number] = [centre.x, centre.y * 0.94, centre.z];
    return {
      target,
      position: [
        target[0] + Math.sin(bearing) * Math.cos(lift) * distance,
        Math.max(0.5, target[1] + Math.sin(lift) * distance),
        target[2] + Math.cos(bearing) * Math.cos(lift) * distance
      ]
    };
  }

  /** One frame drawn now, for measuring. */
  public drawNow(shadows: boolean): void {
    for (const prepare of this.beforeDrawing) prepare(this.camera);
    this.sun.shadow.needsUpdate = shadows;
    this.renderer.info.reset();
    this.display.draw();
  }

  /**
   * Work that compiles shaders ahead or draws elsewhere with this renderer. One at a time, and no frame between:
   * three.js keeps what it draws to in one place, and the picture on screen stays as it is meanwhile.
   */
  public alone<Result>(work: () => Promise<Result>): Promise<Result> {
    this.waiting += 1;
    return this.inTurn(work).finally(() => {
      this.waiting -= 1;
      this.last = 0;
      this.invalidate();
    });
  }

  /** Makes the shaders of an object before it is shown. Frames go on meanwhile. */
  public prepare(object: THREE.Object3D): Promise<void> {
    return this.inTurn(async () => { await this.renderer.compileAsync(object, this.camera, this.scene); });
  }

  private inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.turn.then(work);
    this.turn = result.catch(() => undefined);
    return result;
  }

  /** Resolves when the graphics card has done everything it was told to. Without WebGPU there is no telling, and it resolves at once. */
  public async finished(): Promise<void> {
    await (this.renderer.backend as unknown as { device?: GPUDeviceLike }).device?.queue.onSubmittedWorkDone();
  }

  /** One frame drawn now, as a picture. */
  public async picture(type = 'image/png', quality?: number): Promise<Blob> {
    this.drawNow(this.shadowFrames > 0);
    return new Promise((resolve, reject) => this.renderer.domElement.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture came out empty.'))), type, quality));
  }

  /** A square picture of a box, for the library. The caller has stopped everything else. */
  public async portrait(box: THREE.Box3, pixels: number): Promise<Blob> {
    const { size, insets } = this;
    const camera = this.camera.clone();
    const ratio = this.renderer.getPixelRatio();
    const loop = this.renderer.getAnimationLoop();
    const shadow = this.sun.shadow.needsUpdate;
    await this.renderer.setAnimationLoop(null);
    try {
      this.size = { width: pixels, height: pixels };
      this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
      this.camera.aspect = 1;
      this.camera.clearViewOffset();
      const { position, target } = this.viewOf(box);
      this.camera.position.set(...position);
      this.camera.lookAt(...target);
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(2);
      this.renderer.setSize(pixels, pixels, false);
      await this.renderer.compileAsync(this.scene, this.camera);
      this.drawNow(true);
      const small = document.createElement('canvas');
      small.width = small.height = pixels;
      (small.getContext('2d') as CanvasRenderingContext2D).drawImage(this.renderer.domElement, 0, 0, pixels, pixels);
      return await new Promise<Blob>((resolve, reject) => small.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture came out empty.'))), 'image/webp', 0.82));
    } finally {
      this.size = size;
      this.insets = insets;
      this.camera.copy(camera);
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(size.width, size.height, false);
      this.sun.shadow.needsUpdate = shadow;
      await this.renderer.setAnimationLoop(loop);
      this.invalidate();
    }
  }

  public dispose(): void {
    this.observer.disconnect();
    void this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.tasks.clear();
    this.beforeDrawing.clear();
    this.display.dispose();
    this.woodland.dispose();
    this.groves.dispose();
    this.sky.dispose();
    this.renderer.dispose();
  }

  private free(): { width: number; height: number } {
    const { top, right, bottom, left } = this.insets;
    return { width: Math.max(80, this.size.width - left - right), height: Math.max(80, this.size.height - top - bottom) };
  }

  /** Shifts the picture so that its middle lies in what the panels leave free. */
  private offsetView(): void {
    const { width, height } = this.size;
    if (width === 0) return;
    const { top, right, bottom, left } = this.insets;
    this.camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
    this.invalidate();
  }

  private aimShadow(): void {
    const { shadow, target } = this.sun;
    const reach = this.reach || 20;
    target.position.copy(this.reachAt);
    this.sun.position.copy(this.sunFrom).multiplyScalar(reach * 2 + 10).add(this.reachAt);
    Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 + 20 });
    shadow.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.size = { width, height };
    this.camera.aspect = width / height;
    this.setScale(this.governor.scale, true);
    this.offsetView();
  }

  private setScale(scale = this.governor.scale, resized = false): void {
    if (scale === this.scale && !resized) return;
    this.scale = scale;
    this.renderer.setPixelRatio(this.pixelRatio * scale);
    this.renderer.setSize(this.size.width, this.size.height, false);
  }

  private frame(time: number): void {
    if (this.waiting > 0) return;
    const elapsed = this.last === 0 ? 16 : time - this.last;
    this.last = time;
    const dt = Math.min(0.1, elapsed / 1000);
    let moving = this.controls.autoRotate;
    for (const task of this.tasks) moving = task(dt) || moving;
    const wind = !this.still && (this.grass.updateWind(dt) || this.groves.update(dt));
    const personMoved = this.figure.update(dt, this.still);
    if (this.controls.enabled) this.controls.update(dt);
    if (moving) this.wanted = Math.max(this.wanted, 2);
    if (this.wanted <= 0 && !wind && !personMoved) {
      this.governor.restart();
      this.statsAt = time;
      this.frames = 0;
      return;
    }
    if (this.wanted > 0) this.wanted -= 1;
    const strained = this.governor.sample(elapsed);
    if (strained !== undefined) this.display.pressure(strained);
    // Keep resolution steady while wind or motion runs so camera turns never reallocate the WebGPU swapchain/DoF targets.
    const live = moving || wind || personMoved;
    this.setScale(!live && this.wanted < lighting.stableFrames ? 1 : this.governor.scale);
    const refresh = this.shadowFrames > 0;
    if (refresh) this.shadowFrames--;
    this.drawNow(refresh);
    this.drawn += 1;
    this.frames += 1;
    if (time - this.statsAt >= STATS_EVERY_MS) {
      const { drawCalls, triangles } = this.renderer.info.render;
      this.onStats?.({ fps: (this.frames * 1000) / (time - this.statsAt), drawCalls, triangles });
      this.statsAt = time;
      this.frames = 0;
    }
  }

  /** Frames drawn so far, for tools that wait for a settled picture. */
  public get framesDrawn(): number {
    return this.drawn;
  }

  public get settled(): boolean {
    return this.wanted <= 0 && this.waiting === 0 && this.lightJobs.size === 0 && !this.display.loading;
  }

  /** What a picture depends on besides the scene, to write down beside it. */
  public get drawnWith(): { readonly backend: string; readonly pixels: readonly [number, number]; readonly scale: number } {
    const { width, height } = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const webgpu = (this.renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
    return { backend: webgpu ? 'WebGPU' : 'WebGL 2', pixels: [width, height], scale: this.scale };
  }
}
