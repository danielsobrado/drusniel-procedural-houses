import * as THREE from 'three/webgpu';
import { GENERATOR_VERSION, siteKey, type HouseMesh, type HouseSite } from '../library/index';
import { createHouseBuilder, createWallBuilder } from '../library/three/index';
import { HouseScene, boxOf } from '../engine/HouseScene';
import { LabStage } from '../engine/LabStage';
import type { ViewInsets } from '../engine/view';
import { VillageScene } from '../engine/VillageScene';
import { Walk, type WalkPlan } from '../engine/Walk';
import { WallScene } from '../engine/WallScene';
import { LAB } from '../config/labConfig';
import { Sounds } from '../audio/Sounds';
import { cueOf, musicOf } from '../audio/cues';
import { buttonCue } from '../ui/buttonCues';
import { SoundMenu } from '../ui/SoundMenu';
import { watchLoading } from '../engine/loading';
import { CompareBar, type Side } from '../ui/CompareBar';
import { ExportDialog } from '../ui/ExportDialog';
import { controlled, initialProfile, type Profile } from '../engine/lighting/LightingPolicy';
import { lightingSettings } from '../ui/LightingSettings';
import { Inspector } from '../ui/Inspector';
import { LibraryPanel } from '../ui/LibraryPanel';
import { DyeRing } from '../ui/DyeRing';
import { PaintBar } from '../ui/PaintBar';
import { canBeDyed, dye, dyeOf, dyesOf } from './dyes';
import { QuickBar, type QuickAction } from '../ui/QuickBar';
import { PartBar, type PartAction } from '../ui/PartBar';
import { wallLength } from '../library/walls/index';
import type { ControlGroup } from '../ui/controls';
import { controlGroups } from '../ui/parameters';
import { Shell, type ShownMode } from '../ui/Shell';
import { downloadBlob } from '../utils/download';
import { baseRecipe, isAltered, paletteOf, presetLabel, recipeOf, resetHouse, startProject, withPreset, withSite, type Project, type StageMode, pathsInto } from './Project';
import { differences, withMaterialsOf, withShapeOf } from './compare';
import { FLAT_LAND } from './land';
import { ProjectStore } from './ProjectStore';
import { ProjectFiles } from './ProjectFiles';
import { OpeningEditor } from './OpeningEditor';
import { ResizeEditor } from './ResizeEditor';
import { withPartAction } from './partActions';
import { readShareLink } from './ShareLink';
import { isPainted, paintAll, paintFace, partOf, titleOf, type PaintScope } from './surfaces';
import { ActionRecorder } from './ActionRecorder';
import { SurfaceTool } from './SurfaceTool';
import { TouchGestures, type TouchPoint } from './TouchGestures';
import { finishRecovery, recoveredProject, restartGraphics } from './graphicsRecovery';
import { UiPreferences } from './UiPreferences';
import { WallEditor } from './WallEditor';
import { landOf, terraceLook, wallsOnStage } from './walls';

/** A drag asks for many houses; only the last of a burst is built. */
const BURST_MS = 60;
/** Megabytes of finished houses kept for undo and for coming back. */
/** A device with little memory keeps half. */
const ROOM = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? 0.5 : 1;
const HOUSES_AT_HAND = 96 * ROOM;
/** The same for village designs that are on the graphics card, ready to be set down again. */
const DESIGNS_AT_HAND = 128 * ROOM;
const WORKERS = Math.min(4, Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) / 2)));

/** What decides the house, and so what makes a new one necessary. */
/** Cosine of the turn at which a wing is still seen from its side. */
const PART_IN_SIGHT = 0.3;
/** CSS pixels. */
const SMALL_STAGE = 700;
const houseKey = (project: Project): string => {
  const { preset, custom, changes, edits, reshape, level, site } = project;
  return JSON.stringify([preset, custom, changes, edits, reshape, level, custom ? '' : siteKey(site), pathsInto(project)]);
};
const villageKey = ({ village, site }: Project): string => JSON.stringify([village, siteKey(site)]);

/** Brings project, stage and interface together. */
export class App {
  private readonly shell: Shell;
  private readonly store: ProjectStore;
  private readonly house: HouseScene;
  private readonly village: VillageScene;
  private readonly builder = createHouseBuilder({
    createWorker: () => new Worker(new URL('../library/worker.ts', import.meta.url), { type: 'module' }),
    workers: WORKERS,
    memory: HOUSES_AT_HAND,
    store: { name: 'drusniel-houses' }
  });
  private readonly walls: WallScene;
  private readonly wallEditor: WallEditor;
  private readonly resizer: ResizeEditor;
  private readonly openings: OpeningEditor;
  private readonly parts: PartBar;
  private readonly files: ProjectFiles;
  private readonly inspector: Inspector;
  private readonly libraryPanel: LibraryPanel;
  private readonly paint: PaintBar;
  private readonly ring: DyeRing;
  private readonly quick: QuickBar;
  private readonly surfaces: SurfaceTool;
  private readonly recorder = new ActionRecorder();
  private readonly raycaster = new THREE.Raycaster();
  private readonly preferences = new UiPreferences();
  private readonly exports: ExportDialog;
  private readonly sounds = new Sounds(this.preferences.sound);
  /** A material is only tried on, which is not heard. */
  private trying = false;
  private walker: Walk | null = null;
  private painting = false;
  private resizing = false;
  /** `held`: both are seen from the same place in the same light. */
  private compare: { a: Project; b: Project; side: Side; held: boolean } | null = null;
  private readonly versions: CompareBar;
  private loading = false;
  private shownHouse = '';
  private shownVillage = '';
  private framed = '';
  private pending = 0;
  private jobs = 0;
  /** Rooms being filled behind an open arch. Nothing has to wait for them but a picture. */
  private furnishing = 0;
  private villageProgress: { readonly label: string; readonly value: number } | null = null;
  private panels: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Pixels at the foot of the stage under the tools of the walls. It is taken when the scene is framed, so that a picked tool moves nothing. */
  private under = 0;

  private constructor(project: Project, private readonly stage: LabStage, shell: Shell) {
    this.shell = shell;
    this.store = new ProjectStore(project);
    this.recorder.recordInit(project);
    this.store.onCommit = (after, before, source) => this.recorder.recordProject(before, after, source);
    this.house = new HouseScene(stage, this.builder);
    this.village = new VillageScene(stage, this.builder, DESIGNS_AT_HAND);
    this.walls = new WallScene(stage, createWallBuilder({
      createWorker: () => new Worker(new URL('../library/walls/worker.ts', import.meta.url), { type: 'module' })
    }), (error) => this.report(error));
    this.wallEditor = new WallEditor(shell.viewport, stage, this.walls, {
      plan: () => this.store.project.walls,
      doors: () => (this.store.project.walls.house ? this.house.doors : []),
      change: ({ list, paths, terraces }, commit) => this.store.update({ ...this.store.project, walls: { ...this.store.project.walls, list, paths, terraces } }, commit),
      // All over it, as an edge may pass between its corners.
      site: () => {
        const mesh = this.houseAmongWalls();
        if (!mesh) return [];
        const { min, max } = mesh.bounds;
        return Array.from({ length: 81 }, (_, index) => ({ x: min[0] + ((max[0] - min[0]) * (index % 9)) / 8, z: min[2] + ((max[2] - min[2]) * Math.floor(index / 9)) / 8 }));
      },
      held: () => terraceLook(this.store.project.preset),
      select: () => this.inspector.render(),
      say: (message) => shell.toast(message)
    });
    this.resizer = new ResizeEditor(shell.viewport, stage, this.house, {
      project: () => this.store.project,
      commit: (next) => this.store.update(next),
      pulling: (on) => {
        if (on) this.sounds.play('grab');
        this.draw();
      },
      stepped: () => this.sounds.play('stretch'),
      refused: (reason) => this.refuse(reason)
    });
    this.openings = new OpeningEditor(shell.viewport, stage, {
      project: () => this.store.project,
      change: (next, commit) => this.store.update(next, commit),
      cancel: () => this.store.cancel(),
      ready: () => this.jobs === 0 && this.pending === 0,
      distance: (at) => this.surfaces.distance(at),
      select: (opening) => {
        if (opening) this.sounds.play('grab');
        this.draw();
      },
      refused: (reason) => this.refuse(reason),
      stepped: () => this.sounds.play('stretch'),
      canSelect: () => this.store.project.mode === 'house' && !this.walker && !this.painting && !this.resizer.pulling && !this.resizer.reason(),
      activate: () => this.setResizing(true)
    });
    this.parts = new PartBar(shell.viewport, {
      opening: (action) => (action === 'restore' ? this.openings.restore() : void this.openings.clear()), select: (id) => this.choosePart(id), act: (action) => this.actOnPart(action), join: (on) => { this.resizer.joins = on; }, close: () => this.setResizing(false) });
    this.files = new ProjectFiles(this.builder, () => this.store.project, async () => {
      await this.walls.ready();
      return this.walls.objects;
    });
    void stage.display.apply(controlled ? initialProfile : this.preferences.lighting);
    this.inspector = new Inspector(shell.inspector, {
      lighting: lightingSettings(stage, profile => this.setLighting(profile), mode => this.attempt(async () => {
        if (this.jobs || this.furnishing || stage.lightJobs.size) throw Error('Wait for room lighting to finish before capturing.');
        if (mode === 'voxel' && this.store.project.mode === 'village') throw Error('Choose a single house for voxel lighting.');
        if (['probes','voxel'].includes(mode) && stage.bake === 'transport') throw Error('Choose Performance for this comparison to avoid adding two bounces.');
        const { compareLighting } = await import('../engine/lighting/Comparison.js');
        const result = await stage.alone(() => compareLighting(stage, mode));
        const image = await fetch(result.image);
        downloadBlob(await image.blob(), this.files.name() + '-' + mode + '.jpg');
      })),
      project: () => this.store.project,
      groups: () => this.groups(),
      change: (next, commit) => this.store.update(next, commit),
      cancel: () => this.store.cancel(),
      say: (message) => shell.toast(message)
    }, this.preferences);
    this.libraryPanel = new LibraryPanel(shell.library, (id) => this.pickPreset(id), this.preferences);
    this.versions = new CompareBar(shell.viewport, {
      show: (side) => this.showSide(side),
      take: (what) => this.takeOver(what),
      hold: (held) => {
        if (this.compare) this.compare.held = held;
        this.draw();
      },
      close: () => this.endCompare()
    });
    this.surfaces = new SurfaceTool(shell.viewport, stage, this.house, this.builder, {
      project: () => this.store.project,
      purpose: () => (this.store.project.mode !== 'house' || this.walker || this.resizer.pulling || this.openings.pointing ? null : this.resizing ? 'part' : this.painting ? 'paint' : 'choose'),
      changed: () => this.drawSurface(),
      part: (surface) => {
        if (this.openings.selected) return;
        const part = partOf(this.store.project, surface);
        if (part && part !== this.resizer.selected) this.choosePart(part);
      },
      clicked: (surface, pointerType) => {
        if (pointerType !== 'mouse' || this.painting || this.walker) return;
        if (surface && !this.resizing) {
          const part = partOf(this.store.project, surface);
          if (part && !this.resizer.reason()) {
            this.setResizing(true);
            if (this.resizing) this.choosePart(part);
          }
        } else if (!surface && this.resizing) {
          this.setResizing(false);
        }
      },
      advise: () => !this.preferences.answer('hinted', false),
      advised: () => this.preferences.decide('hinted', true),
      report: (error) => this.report(error)
    });
    this.quick = new QuickBar(shell.viewport, {
      act: (action) => this.actQuickly(action),
      choose: (id) => this.surfaces.choose(id),
      list: () => void this.surfaces.ready()
    });
    this.paint = new PaintBar(shell.viewport, {
      pick: (scope, material) => {
        this.sounds.play('brush');
        this.paintWith(scope, material, true);
      },
      attempt: (scope, material) => {
        this.trying = true;
        if (material === undefined) this.store.cancel();
        else this.paintWith(scope, material, false);
        this.trying = false;
      },
      close: () => this.setPainting(false)
    });
    this.ring = new DyeRing(shell.viewport, {
      pick: (colour) => {
        this.sounds.play('brush');
        this.dyeWith(colour, true);
      },
      attempt: (colour) => {
        this.trying = true;
        if (colour === undefined) this.store.cancel();
        else this.dyeWith(colour, false);
        this.trying = false;
      }
    });
    stage.tasks.add(() => {
      this.placeRing();
      return false;
    });
    this.exports = new ExportDialog(shell.root, (level, options) => this.attempt(() => this.files.saveHouse(level, options)));
    new TouchGestures(stage.renderer.domElement, {
      enabled: () => !this.walker && !this.resizer.pulling && !this.openings.pointing && this.store.project.mode !== 'walls',
      doubleTap: (place) => void this.handleTouchDoubleTap(place),
      longPress: (place) => void this.handleTouchLongPress(place)
    });
    this.bind();
  }

  public static async start(host: HTMLElement): Promise<App> {
    let notice = '';
    let project = await readShareLink(window.location.hash).catch(() => {
      notice = 'That link is damaged, so your last house is shown.';
      return null;
    });
    if (project) window.history.replaceState(null, '', window.location.pathname + window.location.search);
    const recovery = project ? undefined : recoveredProject();
    if (recovery) project = recovery;
    if (!project) {
      const { project: last, damaged } = ProjectStore.stored();
      project = last;
      if (damaged) notice ||= 'What was kept of your last visit cannot be read. It was put aside, and this is a new start.';
    }
    const shell = new Shell(host);
    const app = new App(project, await LabStage.open(shell.viewport, !!recovery), shell);
    shell.onInsets((insets) => {
      // The bars hide while a grip is held. The house must not move under the finger for that.
      if (app.resizer.pulling) return;
      app.panels = insets;
      app.clearView();
    });
    app.stage.setLook(project.scene, paletteOf(project));
    app.draw();
    // A village takes seconds, and says so on the stage.
    const building = app.attempt(() => app.refresh());
    if (project.mode !== 'village') await building;
    if (recovery) {
      finishRecovery();
      shell.toast('Project restored with WebGL 2 for this session.');
    }
    if (notice) shell.toast(notice, 'error');
    return app;
  }

  /** For scripts that photograph the Lab. */
  public get settled(): boolean {
    return this.jobs === 0 && this.furnishing === 0 && this.pending === 0 && !this.house.moving && this.stage.settled;
  }

  /** Everything asked for is there, though it may go on moving. */
  public get filled(): boolean {
    return this.jobs === 0 && this.furnishing === 0 && this.pending === 0;
  }

  public get tools(): { readonly stage: LabStage; readonly house: HouseScene; readonly walls: WallScene; readonly village: VillageScene; readonly store: ProjectStore; readonly walk: Walk | null; readonly resizer: ResizeEditor; readonly surfaces: SurfaceTool; readonly sounds: Sounds; pick(id: string): void; settle(site: HouseSite | null): void } {
    return { stage: this.stage, house: this.house, walls: this.walls, village: this.village, store: this.store, walk: this.walker, resizer: this.resizer, surfaces: this.surfaces, sounds: this.sounds, pick: (id) => this.pickPreset(id), settle: (site) => this.store.update(withSite(this.store.project, site)) };
  }

  /** Turns to a mode, as the buttons at the top do. */
  public show(mode: ShownMode): void {
    this.setMode(mode);
  }

  /** What stands on the stage. */
  public sceneBox(): THREE.Box3 {
    const { mode } = this.store.project;
    if (mode === 'village') return this.village.box();
    return mode === 'walls' ? this.walls.box(this.houseAmongWalls()) : boxOf(this.house.mesh as HouseMesh);
  }

  private get shown(): ShownMode {
    return this.walker ? 'walk' : this.store.project.mode;
  }

  private groups(): ControlGroup[] {
    return controlGroups(this.store.project, this.wallEditor.selected);
  }

  private bind(): void {
    const { shell, stage, store } = this;
    // Who comes for the first time sees the house and three things to do with it.
    this.preferences.decide('panels', this.preferences.answer('panels', ProjectStore.used));
    shell.setPanels(this.preferences.answer('panels', true));
    store.onChange((project, before) => {
      const cue = this.trying ? null : cueOf(project, before);
      // The stones of a wall are heard one by one.
      if (cue && !(cue === 'stone' && project.mode === 'walls' && !stage.still)) this.sounds.play(cue);
      this.sounds.accompany(musicOf(project));
      this.follow(project, before);
    });
    this.walls.onKnock = (stones) => this.sounds.rattle(stones);
    this.house.onKnock = (knocks) => this.sounds.build(knocks);
    this.sounds.accompany(musicOf(store.project));
    new SoundMenu(shell.sound, this.preferences.sound, (sound) => {
      this.preferences.setSound(sound);
      this.sounds.set(sound);
    });
    shell.root.addEventListener('click', ({ target }) => {
      const cue = buttonCue(target as Element);
      if (cue) this.sounds.play(cue);
    }, true);
    shell.onError = () => this.sounds.play('refuse');
    stage.onStatsChange((stats) => shell.setStats(stats));
    shell.onTab((tab) => this.inspector.show(tab));
    shell.onPick('mode', (mode) => this.setMode(mode as ShownMode));
    shell.onPick('view', (side) => {
      this.leaveWalk();
      stage.rig.look(side);
    });
    store.onTrouble = (trouble) => shell.notice(trouble === null ? null : trouble === 'full'
      ? 'This browser has no room left to keep your work. Save it as a file, or it is gone when you close the page.'
      : 'This browser does not let the Lab keep your work. Save it as a file, or it is gone when you close the page.', { label: 'Save project', command: 'save' });
    let told = false;
    watchLoading((loading) => {
      this.loading = loading;
      this.drawState();
    }, () => {
      if (!told) shell.toast('A picture for a material did not load. Reload the page to try again.', 'error');
      told = true;
    });
    const lost = stage.renderer.onDeviceLost.bind(stage.renderer);
    stage.renderer.onDeviceLost = info => {
      lost(info);
      void stage.renderer.setAnimationLoop(null);
      shell.notice('Graphics device lost. Restarting keeps the current project and clears undo history.',
        { label: 'Restart with WebGL 2', command: 'restart-graphics' });
    };
    const commands: Record<string, () => void> = {
      'restart-graphics': () => {
        try { restartGraphics(this.store.project); }
        catch { shell.notice('Save the project before reloading. Recovery storage is unavailable.', { label: 'Save project', command: 'save' }); }
      },
      undo: () => store.undo(),
      redo: () => store.redo(),
      reroll: () => this.reroll(),
      reset: () => {
        store.update(resetHouse(store.project));
        shell.toast('As it was designed. Undo brings your changes back.');
      },
      panels: () => {
        const shown = !this.preferences.answer('panels', true);
        this.preferences.decide('panels', shown);
        shell.setPanels(shown);
      },
      camera: () => shell.toggleCameraMenu(),
      frame: () => this.frame(true),
      turntable: () => {
        this.leaveWalk();
        stage.turntable = !stage.turntable;
        shell.setPressed('turntable', stage.turntable);
      },
      compare: () => (this.compare ? this.endCompare() : this.beginCompare()),
      'notice-close': () => shell.notice(null),
      share: () => void this.attempt(async () => {
        const message = await this.files.share();
        if (message) shell.toast(message);
        this.sounds.play('done');
      }),
      snapshot: () => void this.attempt(async () => {
        downloadBlob(await stage.picture(), `${this.files.name()}.png`);
        this.sounds.play('done');
      }),
      export: () => (store.project.mode === 'village' ? this.exports.explain() : void this.attempt(() => (store.project.mode === 'walls'
        ? this.files.saveWalls()
        : this.exports.open(() => this.builder.build(recipeOf(store.project), { levels: ['near', 'middle', 'far'] }))))),
      'export-recipe': () => this.files.saveRecipe(),
      'copy-repro': () => void this.copyRepro(),
      open: () => shell.fileInput.click(),
      save: () => {
        this.files.save();
        this.sounds.play('done');
      },
      restart: () => {
        this.endCompare();
        store.update(startProject());
        shell.toast('Started over. Undo brings the last house back.');
      },
      help: () => shell.showDialog('help'),
      credits: () => shell.showDialog('credits')
    };
    for (const [id, run] of Object.entries(commands)) shell.onCommand(id, run);
    shell.fileInput.addEventListener('change', () => {
      const [file] = shell.fileInput.files ?? [];
      shell.fileInput.value = '';
      if (file) {
        void this.attempt(async () => {
          const project = await this.files.open(file);
          this.endCompare();
          store.update(project);
          shell.toast(`Opened ${file.name}.`);
        });
      }
    });
    window.addEventListener('keydown', (event) => this.handleKey(event));
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.target instanceof Element && event.target.closest('input, select, dialog')) return;
    const key = event.key.toLowerCase();
    // A material that is only tried on takes part in nothing else.
    if (!['tab', 'shift', 'enter', ' '].includes(key)) {
      this.paint.takeOff();
      this.ring.takeOff();
    }
    // While a size is pulled, the only thing to do is to give up.
    if (this.resizer.pulling) {
      if (key === 'escape') this.resizer.cancel();
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') (event.shiftKey ? this.store.redo() : this.store.undo());
      else if (key === 'y') this.store.redo();
      else return;
      event.preventDefault();
      return;
    }
    if (event.altKey) return;
    if (this.wallEditor.key(key)) {
      event.preventDefault();
      return;
    }
    if (this.openings.step(key)) event.preventDefault();
    else if (key === 'escape') {
      if (this.inspector.cancel() || this.openings.clear()) return;
      this.setResizing(false);
      this.setPainting(false);
      this.leaveWalk();
    } else if (key === 'r') this.reroll();
    else if (key === 's' && !this.walker) this.setResizing(!this.resizing);
    else if (key === 'delete' && this.resizing) this.actOnPart('remove');
    else if (key === 'p') this.setPainting(!this.painting);
    else if (key === 'c') (this.compare ? this.endCompare() : this.beginCompare());
    else if (key === 'f') this.frame(true);
  }

  /** What is said of the chosen surface, wherever it is said. */
  private drawSurface(): void {
    const { chosen, all } = this.surfaces;
    const { project } = this.store;
    if (this.painting) this.paint.show({ surface: chosen, recipe: baseRecipe(project), painted: chosen !== null && isPainted(project, chosen) });
    this.quick.setVisible(project.mode === 'house' && !this.painting && !this.resizing);
    this.quick.render({ walking: this.walker !== null, chosen: chosen?.id ?? null, surfaces: all.map((surface) => ({ id: surface.id, title: titleOf(surface) })) });
  }

  private actQuickly(action: QuickAction): void {
    if (action === 'walk') this.setMode('walk');
    else if (action === 'leave') this.leaveWalk();
    else if (action === 'paint') this.setPainting(true);
    else {
      const { chosen } = this.surfaces;
      const part = chosen && partOf(this.store.project, chosen);
      this.setResizing(true);
      if (part && this.resizing) this.choosePart(part);
    }
  }

  private setLighting(profile: Profile): void {
    const previous = this.stage.bake;
    this.preferences.setLighting(profile);
    void this.stage.display.apply(profile);
    if (previous === this.stage.bake) return;
    this.leaveWalk();
    this.shownHouse = '';
    const { mode, village } = this.store.project;
    if (this.shownVillage) this.village.refreshLights(village.seed);
    if (mode !== 'village') void this.attempt(() => this.refresh());
  }

  private follow(project: Project, before: Project): void {
    if (project.scene !== before.scene || paletteOf(project) !== paletteOf(before)) {
      this.stage.setLook(project.scene, paletteOf(project));
      this.walker?.relight();
      this.house.relight();
      this.village.setWeather();
      if (project.scene.wireframe !== before.scene.wireframe) this.house.setLook(project.scene);
    }
    if (this.walker && (project.mode !== before.mode || project.walls !== before.walls || houseKey(project) !== houseKey(before) || villageKey(project) !== villageKey(before))) this.leaveWalk();
    if (project.mode !== 'house' && this.painting) this.setPainting(false);
    if (project.mode !== 'house') this.setResizing(false);
    this.draw();
    // Walls are built while they are drawn; the rest waits for a pause.
    if (project.mode === 'walls') this.walls.show(wallsOnStage(project.walls), project.walls.terraces);
    window.clearTimeout(this.pending);
    this.pending = window.setTimeout(() => {
      this.pending = 0;
      void this.attempt(() => this.refresh());
    }, BURST_MS);
  }

  /** Interface only; building is `refresh`'s work. */
  private draw(): void {
    const { project, canUndo, canRedo } = this.store;
    const { shell } = this;
    shell.setMode(this.shown);
    shell.setTabs(new Set(this.groups().map(({ tab }) => tab)));
    const { pulling } = this.resizer;
    shell.setEnabled('undo', canUndo && !pulling);
    shell.setEnabled('redo', canRedo && !pulling);
    shell.setEnabled('reset', project.mode === 'house' && !this.walker && !pulling && isAltered(project));
    // What is on stage during a pull is a sketch of a house that is not decided yet.
    for (const id of ['export', 'export-recipe', 'save', 'share', 'snapshot']) shell.setEnabled(id, !pulling && (project.mode !== 'village' || id !== 'export-recipe'));
    this.wallEditor.setActive(project.mode === 'walls' && !this.walker);
    this.wallEditor.render();
    this.resizer.render();
    this.parts.setVisible(this.resizing && !pulling);
    const opening = this.openings.selected;
    this.resizer.setShown(opening === null);
    if (this.resizing) this.parts.render(this.resizer.choices(), this.resizer.selected, this.resizer.hasGrips ? this.resizer.hint : null, opening && { door: opening.door, moved: project.edits.openings?.[opening.key] !== undefined });
    this.openings.render();
    // It hides while a grip is held; the grips do not jump for that.
    if (!pulling) this.resizer.setCovered(this.parts.covers);
    this.surfaces.refresh();
    this.drawSurface();
    this.inspector.render();
    this.libraryPanel.render(project);
    this.drawCompare();
    this.describe();
  }

  private describe(progress = ''): void {
    const { project } = this.store;
    if (project.mode === 'village') {
      this.shell.setLabel(LAB.peoples[project.village.people].label, progress || `${this.village.houses} houses from ${this.village.designCount} designs`);
      return;
    }
    if (project.mode === 'walls') {
      const { list, paths, terraces } = project.walls;
      const metres = list.reduce((sum, wall) => sum + wallLength(wall), 0);
      this.shell.setLabel(`${list.length === 0 ? 'No' : list.length} ${list.length === 1 ? 'wall' : 'walls'}${paths.length === 0 ? '' : ` · ${paths.length} ${paths.length === 1 ? 'path' : 'paths'}`}${terraces.length === 0 ? '' : ` · ${terraces.length} ${terraces.length === 1 ? 'terrace' : 'terraces'}`}`, `${this.walls.triangles.toLocaleString('en')} triangles · ${metres.toFixed(0)} m long${this.walls.overBudget ? ' · one is too long for all its stones' : ''}`);
      return;
    }
    const mesh = this.house.mesh;
    const metres = mesh ? [0, 1, 2].map((k) => ((mesh.bounds.max[k] as number) - (mesh.bounds.min[k] as number)).toFixed(1)).join(' × ') : '';
    this.shell.setLabel(presetLabel(project), mesh ? `${mesh.stats.triangles.toLocaleString('en')} triangles · ${metres} m · built in ${Math.round(mesh.stats.buildMs)} ms` : progress);
  }

  /** Builds whatever the project asks for and the stage does not show yet. */
  private async refresh(): Promise<void> {
    const { project } = this.store;
    this.jobs += 1;
    this.drawState();
    try {
      if (project.mode === 'village') await this.refreshVillage(project);
      else if (project.mode === 'walls') await this.refreshWalls(project);
      else await this.refreshHouse(project);
    } finally {
      this.jobs -= 1;
      this.drawState();
    }
  }

  /** Nothing is ready before its materials are. The last scene stays until then. */
  private drawState(): void {
    if (this.villageProgress) {
      this.shell.setBusy(this.villageProgress.label, this.villageProgress.value);
      return;
    }
    this.shell.setBusy(this.jobs > 0 ? 'Building' : this.loading ? 'Loading materials' : null);
  }

  /** Builds the house if it is not there yet. False when a newer order overtook it. */
  private async buildHouse(project: Project): Promise<boolean> {
    this.village.cancel();
    const key = houseKey(project);
    if (key !== this.shownHouse) {
      this.shownHouse = key;
      try {
        if (!(await this.house.show(recipeOf(project), project.level, `${project.preset} ${project.custom ? 'custom' : ''}`))) return false;
      } catch (error) {
        this.shownHouse = '';
        this.house.endSketch();
        this.store.reject(project);
        throw error;
      }
    }
    return true;
  }

  /** Rooms that show through an open arch are filled once the house stands. */
  private async furnish(): Promise<void> {
    this.furnishing += 1;
    try {
      await this.house.furnish();
    } finally {
      this.furnishing -= 1;
    }
  }

  private async refreshHouse(project: Project): Promise<void> {
    if (!(await this.buildHouse(project)) || this.store.project.mode !== 'house') return;
    this.house.lift(0);
    this.setStage('house');
    this.house.settle();
    this.surfaces.refresh();
    this.resizer.render();
    this.describe();
    if (project.level === 'near') void this.attempt(() => this.furnish());
    const framed = `house ${project.preset} ${project.custom ? 'custom' : ''}`;
    if (framed !== this.framed) {
      const first = this.framed === '';
      this.framed = framed;
      // Two versions are judged from the same place.
      if (!this.compare?.held) this.frame(!first);
    }
  }

  private async refreshWalls(project: Project): Promise<void> {
    this.walls.show(wallsOnStage(project.walls), project.walls.terraces);
    if (project.walls.house && !(await this.buildHouse(project))) return;
    await this.walls.ready();
    const { mode, walls } = this.store.project;
    // While somebody still draws, the ground can wait.
    if (mode !== 'walls' || walls !== project.walls) return;
    const mesh = this.houseAmongWalls();
    this.house.lift(mesh ? landOf(walls).at((mesh.bounds.min[0] + mesh.bounds.max[0]) / 2, (mesh.bounds.min[2] + mesh.bounds.max[2]) / 2) : 0);
    this.setStage('walls');
    this.walls.settle(this.houseAmongWalls(), this.houseAmongWalls() ? this.house.standing() : [], walls.paths, landOf(walls));
    if (walls.house) void this.attempt(() => this.house.findDoors());
    this.describe();
    if (this.framed !== 'walls') {
      const first = this.framed === '';
      this.framed = 'walls';
      this.frame(!first);
    }
  }

  private houseAmongWalls(): HouseMesh | null {
    return this.store.project.walls.house ? this.house.mesh : null;
  }

  private async refreshVillage(project: Project): Promise<void> {
    const key = villageKey(project);
    if (key !== this.shownVillage) {
      this.shownVillage = key;
      this.villageProgress = { label: 'Preparing village…', value: 0.06 };
      this.drawState();
      try {
        this.populated = '';
        const ok = await this.village.show(project.village, project.site, (done, all) => {
          this.describe(`Building ${done} of ${all} designs`);
          this.villageProgress = { label: `Building village (${done}/${all})…`, value: 0.08 + 0.68 * (done / Math.max(1, all)) };
          this.drawState();
        });
        if (!ok) {
          if (this.shownVillage === key) this.shownVillage = '';
          this.villageProgress = null;
          this.drawState();
          return;
        }
      } catch (error) {
        this.shownVillage = '';
        this.villageProgress = null;
        this.drawState();
        throw error;
      }
    }
    if (this.store.project.mode !== 'village') {
      this.villageProgress = null;
      this.drawState();
      return;
    }
    this.villageProgress = { label: 'Laying streets & meadow…', value: 0.8 };
    this.drawState();
    this.setStage('village');
    this.village.settle();
    this.describe();
    const town = `${villageKey(project)} ${project.site?.biome ?? ''}`;
    if (town === this.populated) {
      this.villageProgress = null;
      this.drawState();
    } else {
      void this.attempt(() => this.populate(project));
    }
    if (!this.framed.startsWith('village')) {
      const first = this.framed === '';
      this.framed = 'village';
      this.frame(!first);
    }
  }

  private populated = '';

  /** People, trees and ground come when the houses stand. */
  private async populate(project: Project): Promise<void> {
    // The same town on the same land stands already.
    const town = `${villageKey(project)} ${project.site?.biome ?? ''}`;
    if (town === this.populated) return;
    this.populated = town;
    this.furnishing += 1;
    this.villageProgress = { label: 'Populating village — folk, trees & stones…', value: 0.9 };
    this.drawState();
    try {
      await this.village.fill(project.village, project.site);
    } catch (error) {
      this.populated = '';
      throw error;
    } finally {
      this.furnishing -= 1;
      if (this.furnishing === 0) {
        this.villageProgress = null;
        this.drawState();
      }
    }
  }

  private setStage(mode: StageMode): void {
    this.stage.setStandalone(mode === 'house');
    this.house.setVisible(mode === 'house' || (mode === 'walls' && this.store.project.walls.house));
    this.walls.setVisible(mode === 'walls');
    this.village.setVisible(mode === 'village');
    this.stage.invalidate();
  }

  /** The middle of the picture lies in what panels and the tools of the walls leave free. */
  private clearView(): void {
    this.stage.setInsets({ ...this.panels, bottom: Math.max(this.panels.bottom, this.under) });
  }

  private frame(fly: boolean): void {
    this.leaveWalk();
    this.under = this.wallEditor.covers;
    this.clearView();
    const { mode } = this.store.project;
    const { mesh } = this.house;
    if (mode === 'house' && !mesh) return;
    const view = mode === 'village' ? this.stage.viewOf(this.village.box(), 0.5, 0.38)
      : mode === 'walls' ? this.stage.viewOf(this.walls.box(this.houseAmongWalls()), 0.45, 0.5, true)
        : this.stage.viewOf(boxOf(mesh as HouseMesh));
    if (fly) this.stage.rig.fly(view);
    else this.stage.rig.set(view);
  }

  private pickPreset(id: string): void {
    this.leaveWalk();
    this.surfaces.choose(null);
    if (this.painting) this.setPainting(false);
    this.preferences.remember(id);
    this.store.update(withPreset(this.store.project, id));
  }

  private reroll(): void {
    const { project } = this.store;
    const locked = project.mode === 'walls' ? null : this.inspector.lockedSeed;
    if (locked) {
      this.inspector.showLocks();
      this.shell.toast(`${locked} is locked, so the seed stays. Open its lock to roll another.`);
      return;
    }
    if (project.mode === 'walls') {
      const only = this.wallEditor.selected;
      const list = project.walls.list.map((wall) => (only === null || wall.id === only ? { ...wall, seed: wall.seed + 1, revision: wall.revision + 1 } : wall));
      this.store.update({ ...project, walls: { ...project.walls, list } });
      return;
    }
    this.store.update(project.mode === 'village'
      ? { ...project, village: { ...project.village, seed: project.village.seed + 1 } }
      : { ...project, changes: { ...project.changes, seed: recipeOf(project).seed + 1 } });
  }

  private setMode(mode: ShownMode): void {
    if (mode === 'walk') {
      if (!this.walker) this.beginWalk();
      return;
    }
    this.leaveWalk();
    if (mode !== this.store.project.mode) {
      if (mode === 'village' && villageKey(this.store.project) !== this.shownVillage) {
        this.villageProgress = { label: 'Preparing village…', value: 0.04 };
      } else if (mode !== 'village') {
        this.villageProgress = null;
      }
      this.drawState();
      this.store.update({ ...this.store.project, mode });
    }
  }

  private beginWalk(): void {
    if (this.jobs > 0) {
      this.shell.toast('Still building. Try again in a moment.');
      return;
    }
    this.setPainting(false);
    this.setResizing(false);
    this.shell.openPanel(null);
    this.walker = new Walk(this.stage, this.builder, this.walkPlan(), this.shell.pad, () => this.shell.toast('This one has no rooms, but you can walk on and round it.'), (error) => this.report(error));
    this.shell.setPressed('turntable', false);
    this.draw();
  }

  /** Where a walk starts, what opens to it and what only stands in its way. */
  public walkPlan(): WalkPlan {
    const { mode } = this.store.project;
    const { mesh } = this.house;
    if (mode === 'village') return { place: this.village.entrance(), houses: this.village.visitables(), others: [], land: this.village.land, atDoor: false };
    if (mode === 'walls') {
      const house = this.houseAmongWalls();
      return { place: { x: 1.4, z: this.walls.box(house).max.z + 6, yaw: 0 }, houses: house ? this.house.visitables() : [], others: this.walls.obstacles(), land: landOf(this.store.project.walls), atDoor: false };
    }
    return { place: { x: 0.8, z: (mesh?.bounds.max[2] ?? 0) + 7, yaw: 0 }, houses: this.house.visitables(), others: [], land: FLAT_LAND, atDoor: true };
  }

  private leaveWalk(): void {
    if (!this.walker) return;
    this.walker.dispose();
    this.walker = null;
    this.draw();
  }

  private setPainting(on: boolean): void {
    if (on === this.painting || (on && this.store.project.mode !== 'house')) return;
    this.leaveWalk();
    if (on) this.setResizing(false);
    this.painting = on;
    this.shell.setPainting(on);
    if (on) {
      this.shell.openPanel(null);
      if (this.store.project.level !== 'near') this.store.update({ ...this.store.project, level: 'near' });
    } else this.paint.close();
    this.draw();
  }

  /** Moves the point of view to a terrain spot, or selects and focuses a tapped construction part. */
  private async handleTouchDoubleTap(place: TouchPoint): Promise<void> {
    if (this.walker || this.resizer.pulling || this.openings.pointing) return;
    const { mode } = this.store.project;
    if (mode === 'house') {
      await this.surfaces.ready();
      if (this.walker || this.resizer.pulling || this.store.project.mode !== 'house') return;
      const found = this.surfaces.at(place);
      if (found !== null) {
        const spot = this.surfaces.spotAt(place);
        this.surfaces.choose(found);
        this.sounds.play('page');
        if (this.resizing) {
          const surface = this.surfaces.all.find((entry) => entry.id === found);
          const part = surface && partOf(this.store.project, surface);
          if (part && part !== this.resizer.selected) this.choosePart(part);
        } else if (spot) {
          this.stage.rig.focus(spot, { minDistance: 4.5, maxDistance: 16 });
        }
        return;
      }
      const groundHit = this.pickWorldPoint(place, this.stage.ground.mesh);
      if (groundHit) {
        this.surfaces.choose(null);
        this.stage.rig.focus(groundHit, { lift: 1.1, minDistance: 5, maxDistance: 22 });
      }
      return;
    }
    if (mode === 'village') {
      const buildingHit = this.pickWorldPoint(place, this.village.group);
      if (buildingHit) {
        this.sounds.play('page');
        this.stage.rig.focus(buildingHit, { lift: 1.2, minDistance: 6, maxDistance: 22 });
        return;
      }
      const groundHit = this.pickWorldPoint(place, this.stage.ground.mesh);
      if (groundHit) this.stage.rig.focus(groundHit, { lift: 1.2, minDistance: 7, maxDistance: 28 });
    }
  }

  /** Long-pressing a house part opens Shape mode (or Paint mode when already shaping); long-pressing terrain steps back. */
  private async handleTouchLongPress(place: TouchPoint): Promise<void> {
    if (this.walker || this.resizer.pulling || this.openings.pointing) return;
    const { mode } = this.store.project;
    if (mode === 'house') {
      await this.surfaces.ready();
      if (this.walker || this.resizer.pulling || this.store.project.mode !== 'house') return;
      const found = this.surfaces.at(place);
      if (found !== null) {
        const surface = this.surfaces.all.find((entry) => entry.id === found);
        const part = surface && partOf(this.store.project, surface);
        this.sounds.play('grab');
        if (!this.resizing) {
          this.surfaces.choose(found);
          this.setResizing(true);
          if (part && this.resizing) this.choosePart(part);
          if (this.resizing) this.shell.toast('Shape mode — drag handles to resize');
        } else {
          this.surfaces.choose(found);
          this.setPainting(true);
          if (this.painting) this.shell.toast('Paint mode — pick a material');
        }
        return;
      }
      if (this.resizing) this.setResizing(false);
      else if (this.painting) this.setPainting(false);
      else this.frame(true);
      return;
    }
    if (mode === 'village') {
      this.sounds.play('grab');
      this.setMode('walk');
    }
  }

  private pickWorldPoint(place: TouchPoint, target: THREE.Object3D): THREE.Vector3 | null {
    const { left, top, width, height } = this.stage.renderer.domElement.getBoundingClientRect();
    if (width <= 0 || height <= 0) return null;
    const x = ((place.clientX - left) / width) * 2 - 1;
    const y = 1 - ((place.clientY - top) / height) * 2;
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.stage.camera);
    const hits = this.raycaster.intersectObject(target, true);
    return hits[0]?.point.clone() ?? null;
  }

  /** Grips to pull the house by. */
  private setResizing(on: boolean): void {
    if (on === this.resizing || (on && this.store.project.mode !== 'house')) return;
    const reason = on ? this.resizer.reason() : null;
    if (reason) {
      this.shell.toast(reason);
      return;
    }
    if (on) {
      this.leaveWalk();
      this.setPainting(false);
      this.shell.openPanel(null);
    }
    this.resizing = on;
    this.resizer.setActive(on);
    this.openings.setActive(on);
    // They tell what hides a window from a finger.
    if (on) void this.attempt(() => this.surfaces.ready());
    this.shell.setPressed('resize', on);
    this.parts.say(null);
    this.draw();
  }

  private choosePart(id: string): void {
    this.resizer.select(id);
    this.parts.say(null);
    this.draw();
    this.facePart();
  }

  /** Builds on to the house, or changes what was built: one step that can be undone. */
  private actOnPart(action: PartAction): void {
    const { project, part, message } = withPartAction(this.store.project, this.resizer.selected, action);
    if (project !== this.store.project) this.store.update(project);
    if (part) this.resizer.select(part);
    this.refuse(message);
    this.draw();
    if (part) this.facePart();
  }

  /** Says why something could not be done, or with null takes back what was said. */
  private refuse(reason: string | null): void {
    if (reason) this.sounds.play('refuse');
    this.parts.say(reason);
  }

  /** Walks round the house when the part with the grips is behind it, and on a small stage up to it: grips need room for a finger. */
  private facePart(): void {
    const part = this.resizer.standing;
    if (!part) return;
    const { facing, box } = part;
    const { camera, controls } = this.stage;
    const [x, z] = [camera.position.x - controls.target.x, camera.position.z - controls.target.z];
    const near = this.stage.renderer.domElement.clientWidth < SMALL_STAGE;
    if (!near && x * facing[0] + z * facing[2] > Math.hypot(x, z) * PART_IN_SIGHT) return;
    this.stage.rig.fly(this.stage.viewOf(box.expandByScalar(near ? 0.4 : 2.5), Math.atan2(facing[0], facing[2]) + 0.6, 0.42));
  }

  private beginCompare(): void {
    const { project } = this.store;
    this.compare = { a: project, b: project, side: 'b', held: true };
    this.drawCompare();
    this.shell.toast('A holds this version. Change something, then switch between A and B.');
  }

  private drawCompare(): void {
    const { compare } = this;
    this.shell.setPressed('compare', compare !== null);
    if (!compare) {
      this.versions.render(null);
      return;
    }
    const { project } = this.store;
    const [a, b] = compare.side === 'a' ? [project, compare.b] : [compare.a, project];
    this.versions.render({ side: compare.side, held: compare.held, differences: differences(compare.held ? { ...a, scene: b.scene } : a, b, this.groups()) });
  }

  private showSide(side: Side): void {
    const { compare } = this;
    if (!compare || side === compare.side) return;
    const { project } = this.store;
    compare[compare.side] = project;
    compare.side = side;
    this.store.update(compare.held ? { ...compare[side], scene: project.scene } : compare[side]);
  }

  /** The version on stage takes the shape or the materials of the other: one step that can be undone. */
  private takeOver(what: 'shape' | 'materials'): void {
    const { compare } = this;
    if (!compare) return;
    const other = compare[compare.side === 'a' ? 'b' : 'a'];
    this.store.update(what === 'shape' ? withShapeOf(this.store.project, other) : withMaterialsOf(this.store.project, other));
  }

  private endCompare(): void {
    this.compare = null;
    this.drawCompare();
  }

  /** The colours stand round the place that was tapped, wherever the camera goes. */
  private placeRing(): void {
    const { chosen, tapped } = this.surfaces;
    if (!this.painting || !chosen || !tapped || !canBeDyed(chosen)) {
      this.ring.place(null);
      return;
    }
    this.ring.show(dyesOf(this.store.project.preset), dyeOf(chosen));
    this.ring.place(tapped, this.paint.covers);
  }

  private dyeWith(colour: string | null, commit: boolean): void {
    if (colour === null) {
      this.paintWith(this.paint.reach, null, commit);
      return;
    }
    const { chosen, all } = this.surfaces;
    if (chosen) this.store.update(dye(this.store.project, all, chosen, colour, this.paint.reach), commit);
  }

  /** Paints the chosen surface, or with `commit` false only tries the material on. */
  private paintWith(scope: PaintScope, material: string | null, commit: boolean): void {
    const { chosen, all } = this.surfaces;
    const { project } = this.store;
    if (chosen) this.store.update(scope === 'face' ? paintFace(project, chosen, material) : paintAll(project, all, chosen.family, material), commit);
  }

  private async attempt(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      // Called off by the person.
      if ((error as Error | null)?.name !== 'AbortError') this.report(error);
    }
  }

  private async copyRepro(): Promise<void> {
    const bundle = this.recorder.bundle({
      project: this.store.project,
      camera: this.stage.rig.view(),
      generatorVersion: GENERATOR_VERSION
    });
    const text = JSON.stringify(bundle, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    this.sounds.play('done');
    this.shell.toast(`Copied repro (${bundle.stepCount} steps) to clipboard`);
  }

  private report(error: unknown): void {
    this.recorder.recordError(error);
    console.error(error);
    this.shell.toast(error instanceof Error ? error.message : 'That did not work.', 'error');
  }
}
