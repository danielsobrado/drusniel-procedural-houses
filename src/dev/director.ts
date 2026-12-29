import type { App } from '../app/App';
import { lookOf, recipeOf, startProject, withPeople, withPreset, withSite, type Project, type SceneLook, type StageMode, type VillageLook } from '../app/Project';
import { wallsOfExample } from '../app/walls';
import { LAB, type TimeId } from '../config/labConfig';
import { GENERATOR_VERSION } from '../library/generatorVersion.generated';
import { normalizeHouseEdits, type HouseEditsInput } from '../library/extend/index';
import { serializeHouseRecipe } from '../library/HouseRecipe';
import { HOUSE_PRESETS } from '../library/presets';
import { normalizeHouseSite, type HouseSite } from '../library/site';

type Triple = readonly [number, number, number];

/** What to picture: everything left out is as the Lab starts. */
export interface Shot {
  readonly trial?: 'contact' | 'ssr' | 'probes' | 'voxel';
  readonly mode?: StageMode;
  readonly design?: string;
  /** Laid over the design's recipe, such as `{ "seed": 9 }`. */
  readonly recipe?: Record<string, unknown>;
  /** Walls pulled out and extensions added by hand. */
  readonly edits?: HouseEditsInput;
  readonly reshape?: Record<string, number>;
  /** The place it stands in, such as `{ "biome": "taiga", "height": 900 }`. */
  readonly site?: HouseSite;
  readonly village?: Partial<VillageLook>;
  /** One of the walls to start from, such as `ways`. */
  readonly walls?: string;
  readonly time?: TimeId;
  readonly scene?: Partial<SceneLook>;
  /** From where to where. Left out, the whole scene is seen from `bearing` and `lift`, in degrees. `street` is an eye at this height where a walk begins. */
  readonly camera?: { readonly from?: Triple; readonly to?: Triple; readonly bearing?: number; readonly lift?: number; readonly closer?: number; readonly street?: number };
  /**
   * Stands in a room and looks at its brightest window, or turned from it by `turn` degrees. With `beside` it stands `back` metres before that
   * piece of furniture, `turn` degrees round it. `tilt` looks down when it is negative.
   */
  readonly inside?: { readonly room?: number; readonly window?: number; readonly turn?: number; readonly back?: number; readonly beside?: string; readonly tilt?: number;
    /** Stands outside its door instead, `back` metres before it, `aside` metres to the right, and looks in. */
    readonly before?: boolean; readonly aside?: number };
  /** Leaves the panels of the Lab in the picture. */
  readonly panels?: boolean;
}

/** Everything that has to be the same for two pictures to be compared. */
export interface ShotRecord {
  readonly generator: string;
  readonly recipe: string;
  readonly seed: number;
  readonly time: TimeId;
  readonly scene: SceneLook;
  readonly camera: { readonly position: Triple; readonly target: Triple; readonly fieldOfView: number };
  readonly backend: string;
  readonly lighting: import('../engine/lighting/LightingDisplay').LightingDisplay['state'];
  readonly bake: string;
  readonly lightStats: import('../engine/LabStage').LabStage['lightStats'];
  readonly pendingLights: number;
  readonly droppedRooms: number[];
  readonly samples: number;
  readonly pixels: readonly [number, number];
  readonly scale: number;
  readonly pixelRatio: number;
  readonly browser: string;
  /** Of the house as it is shown: near nothing when it came from memory. */
  readonly buildSteps: Readonly<Record<string, number>>;
}

export interface ShotReport {
  readonly comparison?: { image:string; mode: string; slices: number[]; drawCalls: number; triangles: number };
  readonly record: ShotRecord;
  readonly triangles: number;
  readonly drawCalls: number;
  /** Milliseconds until each part of a town stood. */
  readonly town?: Readonly<Record<string, number>>;
  /** Rooms of the house that was entered, with what they have. */
  readonly rooms?: readonly { readonly floor: number; readonly area: number; readonly windows: number; readonly doors: number; readonly use: string; readonly pieces: string }[];
}

const LONGEST_WAIT = 90_000;
const DEGREE = Math.PI / 180;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(ready: () => boolean, what: string): Promise<void> {
  const end = performance.now() + LONGEST_WAIT;
  while (!ready()) {
    if (performance.now() > end) throw new Error(`Waited too long for ${what}.`);
    await pause(40);
  }
}

function projectOf({ mode, design, recipe, edits, reshape, village, walls, time, scene, site }: Shot): Project {
  if (design && !HOUSE_PRESETS.some(({ id }) => id === design)) throw new Error(`There is no design called ${design}.`);
  if (time && !(time in LAB.times)) throw new Error(`There is no time called ${time}, only ${Object.keys(LAB.times).join(', ')}.`);
  if (village?.people && !(village.people in LAB.peoples)) throw new Error(`There is no people called ${village.people}, only ${Object.keys(LAB.peoples).join(', ')}.`);
  const example = LAB.walls.examples.find(({ id }) => id === walls);
  if (walls && !example) throw new Error(`There are no walls called ${walls}, only ${LAB.walls.examples.map(({ id }) => id).join(', ')}.`);
  const start = startProject();
  const placed = design ? withPreset(start, design) : start;
  if (site && !normalizeHouseSite(site)) throw new Error(`There is no biome called ${String(site.biome)}.`);
  const home = { ...(village?.people ? withPeople(placed, village.people) : placed), mode: mode ?? 'house' };
  const project = site ? withSite(home, site) : home;
  return {
    ...project,
    mode: mode ?? (example ? 'walls' : 'house'),
    ...(example ? { walls: wallsOfExample(example) } : {}),
    changes: { ...project.changes, ...recipe },
    edits: normalizeHouseEdits(edits),
    reshape: { ...project.reshape, ...reshape },
    village: { ...project.village, ...village },
    scene: { ...project.scene, ...(time ? lookOf(time) : {}), figure: false, ...scene }
  };
}

/** Leaves nothing but the picture in the window. */
function setPanels(shown: boolean): void {
  document.querySelector('#director')?.remove();
  if (shown) return;
  const style = document.createElement('style');
  style.id = 'director';
  style.textContent = '.viewport{position:fixed!important;inset:0!important;z-index:9999}.viewport>*:not(canvas){display:none!important}';
  document.head.append(style);
}

async function goInside(app: App, { room = 0, window: pick = 0, turn = 0, back = 1.2, beside, tilt = 0, before = false, aside = 0 }: NonNullable<Shot['inside']>): Promise<ShotReport['rooms']> {
  app.show('walk');
  app.tools.walk?.approach();
  await until(() => (app.tools.walk?.open.length ?? 0) > 0, 'a house to open. It may have no room to go into');
  const { walk, stage } = app.tools;
  const source = walk?.open[0]?.source;
  if (!walk || !source) throw new Error('The house closed again.');
  const { rooms } = source.interior;
  const chosen = rooms[room];
  if (!chosen) throw new Error(`This house has ${rooms.length} rooms.`);
  const { from } = stage.sunlight;
  const sunny = ([x, z]: readonly [number, number]): number => x * from.x + z * from.z;
  const windows = chosen.openings.filter(({ kind }) => kind === 'window').sort((a, b) => sunny(b.normal) - sunny(a.normal));
  const target = windows[pick] ?? chosen.openings[0];
  const piece = beside === undefined ? undefined : chosen.pieces.find(({ id }) => id === beside);
  if (beside !== undefined && !piece) throw new Error(`There is no ${beside} in this room, only ${chosen.pieces.map(({ id }) => id).join(', ')}.`);
  const [mx, mz] = piece ? [piece.x, piece.z] : chosen.middle;
  const doorway = [...chosen.openings].filter(({ kind }) => kind !== 'window').sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const yaw = (before && doorway ? Math.atan2(doorway.normal[0], doorway.normal[1]) + Math.atan2(aside, back) : piece ? piece.yaw : target ? Math.atan2(mx - target.centre[0], mz - target.centre[2]) : 0) + turn * DEGREE;
  if (before && !doorway) throw new Error('This room has no door.');
  // The room's own frame turns with the house.
  const [x, z] = before && doorway
    ? [doorway.centre[0] + doorway.normal[0] * back + doorway.normal[1] * aside, doorway.centre[2] + doorway.normal[1] * back - doorway.normal[0] * aside]
    : [mx + Math.sin(yaw) * back, mz + Math.cos(yaw) * back];
  const [cos, sin] = [Math.cos(source.yaw), Math.sin(source.yaw)];
  walk.body.stand({ x: source.x + x * cos + z * sin, z: source.z - x * sin + z * cos, yaw: yaw + source.yaw }, (source.y ?? 0) + (before ? 0 : Math.max(0, chosen.floor)));
  walk.body.tilt(tilt * DEGREE);
  return rooms.map(({ floor, area, openings, use, pieces }) => ({
    use, pieces: pieces.map(({ id }) => id).join(' '), floor, area: Math.round(area), windows: openings.filter(({ kind }) => kind === 'window').length, doors: openings.filter(({ kind }) => kind !== 'window').length
  }));
}

async function digest(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes.subarray(0, 6)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function recordOf(app: App, project: Project): Promise<ShotRecord> {
  const { stage, house, walk } = app.tools;
  const recipe = recipeOf(project);
  const round = (value: number): number => Math.round(value * 1000) / 1000;
  const { position, fov } = stage.camera;
  const { target } = stage.controls;
  const mesh = walk?.open[0]?.mesh ?? house.mesh;
  return {
    generator: GENERATOR_VERSION,
    recipe: await digest(serializeHouseRecipe(recipe)),
    seed: recipe.seed,
    time: project.scene.time,
    scene: project.scene,
    camera: { position: [round(position.x), round(position.y), round(position.z)], target: [round(target.x), round(target.y), round(target.z)], fieldOfView: fov },
    ...stage.drawnWith,
    droppedRooms: Array.from(mesh?.transport?.droppedRooms ?? []),
    samples: mesh?.transport ? mesh.transport.starts.length-1 : 0,
    lighting: stage.display.state, bake: stage.bake, pendingLights: stage.lightJobs.size, lightStats: {...stage.lightStats},
    pixelRatio: window.devicePixelRatio,
    browser: navigator.userAgent.replace(/^.*(Chrome|Edg)/u, '$1'),
    buildSteps: Object.fromEntries(Object.entries(mesh?.stats.steps ?? {}).map(([step, ms]) => [step, Math.round(ms)]))
  };
}

/** Sets the stage for a picture, and answers when nothing changes any more. */
export async function direct(app: App, shot: Shot): Promise<ShotReport> {
  setPanels(shot.panels === true);
  await until(() => app.tools.walk !== null || app.settled, 'the Lab');
  const project = projectOf(shot);
  app.tools.stage.still = true;
  app.show(project.mode);
  app.tools.store.update(project);
  await pause(300);
  await until(() => app.settled, 'the scene to be built');
  const { stage } = app.tools;
  const { street, bearing = 36, lift = 14, closer = 1 } = shot.camera ?? {};
  let { from, to } = shot.camera ?? {};
  if (street !== undefined) {
    const { place: { x, z, yaw }, land } = app.walkPlan();
    const eye = land.at(x, z) + street;
    from ??= [x, eye, z];
    to ??= [x - Math.sin(yaw) * 12, eye + 0.9, z - Math.cos(yaw) * 12];
  }
  const rooms = shot.inside && await goInside(app, shot.inside);
  if (!rooms) {
    const whole = stage.viewOf(app.sceneBox(), bearing * DEGREE, lift * DEGREE);
    const target = to ?? whole.target;
    const position = from ?? (whole.position.map((value, k) => target[k as 0] + (value - whole.target[k as 0]) / closer) as unknown as Triple);
    stage.rig.set({ position: [...position], target: [...target] } as never);
    stage.look();
  }
  // Light, dust and doors settle in a room; elsewhere the last sharp frame is waited for.
  await until(() => app.settled, 'the final picture and room lighting');
  const comparison = shot.trial && await stage.alone(async () => {
    const { compareLighting } = await import('../engine/lighting/Comparison.js');
    return compareLighting(stage,shot.trial);
  });
  const { triangles, drawCalls } = stage.renderer.info.render;
  return { comparison, triangles, drawCalls, ...(project.mode === 'village' ? { town: app.tools.village.filledIn } : {}), record: await recordOf(app, project), ...(rooms ? { rooms } : {}) };
}

export interface Timing {
  readonly drawCalls: number;
  readonly triangles: number;
  /** Milliseconds a frame: to give the orders, and until the graphics card is done. */
  readonly orders: number;
  readonly frame: number;
}

/** Times the scene as it stands, without and with its shadows drawn anew. */
export async function measure(app: App, frames: number): Promise<{ readonly still: Timing; readonly withShadows: Timing }> {
  const { stage } = app.tools;
  const run = async (shadows: boolean): Promise<Timing> => {
    let orders = 0;
    const start = performance.now();
    for (let i = 0; i < frames; i += 1) {
      const before = performance.now();
      stage.drawNow(shadows);
      orders += performance.now() - before;
    }
    await stage.finished();
    const { drawCalls, triangles } = stage.renderer.info.render;
    const each = (ms: number): number => Math.round((ms / frames) * 100) / 100;
    return { drawCalls, triangles, orders: each(orders), frame: each(performance.now() - start) };
  };
  await run(true);
  return { still: await run(false), withShadows: await run(true) };
}
