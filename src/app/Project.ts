import { LAB, type Climate, type GroundId, type Palette, type PaletteId, type PeopleId, type TimeId } from '../config/labConfig';
import {
  HOUSE_BIOMES, HOUSE_RESHAPE_LIMITS, NO_EDITS, editHouse, isEdited, normalizeHouseEdits, normalizeHouseRecipe, normalizeHouseSite, pathCuts, reshapeHouse, siteKey, siteWeather, withLastingEdits,
  type HouseCut, type HouseEdits, type HouseLevel, type HouseRecipe, type HouseRecipeInput, type HouseReshape, type HouseSite
} from '../library/index';
import { HOUSE_PRESETS } from '../library/presets';
import { labRecipe } from './labRecipe';
import { pathLine, wallLine, type WallPath } from '../library/walls/index';
import { HOUSE_LOOKS, type HouseLookId } from '../library/three/looks';
import { exampleWalls, normalizeWalls, type WallsLook } from './walls';

export type StageMode = 'house' | 'village' | 'walls';
const MODES: readonly StageMode[] = ['house', 'village', 'walls'];

export interface SceneLook {
  /** How the houses are finished. */
  readonly look: HouseLookId;
  /** The colours of the scene: those of whoever lives here, none but the houses' own, or one by name. */
  readonly palette: 'people' | 'built' | PaletteId;
  readonly time: TimeId;
  readonly sun: number;
  readonly turn: number;
  readonly power: number;
  readonly exposure: number;
  readonly fog: number;
  readonly dusk: number;
  /** How dusty the air indoors is, where sunbeams fall in. */
  readonly rays: number;
  readonly snow: number;
  /** Snow that falls. */
  readonly flakes: number;
  readonly wet: number;
  readonly moss: number;
  readonly grime: number;
  readonly wear: number;
  readonly ground: GroundId;
  readonly blades: number;
  readonly figure: boolean;
  readonly wireframe: boolean;
}

export interface VillageLook {
  readonly people: PeopleId;
  readonly houses: number;
  readonly spacing: number;
  readonly props: number;
  /** How many people are out, and 0 to 1 for the trees and rocks of the land. */
  readonly folk: number;
  readonly greenery: number;
  /** How uneven the ground is, 0 to 1. */
  readonly hills: number;
  readonly seed: number;
}

/** All that a link or a file has to hold: a preset and what is different from it. */
export interface Project {
  readonly mode: StageMode;
  readonly preset: string;
  /** The whole recipe, when it came from a file and belongs to no preset. */
  readonly custom: HouseRecipeInput | null;
  readonly changes: HouseRecipeInput;
  /** Walls pulled out and extensions added by hand. */
  readonly edits: HouseEdits;
  readonly reshape: HouseReshape;
  readonly level: HouseLevel;
  /** The place it stands in. Null is as designed: the land its people come from. */
  readonly site: Required<HouseSite> | null;
  readonly scene: SceneLook;
  readonly village: VillageLook;
  readonly walls: WallsLook;
}

const AS_DESIGNED: HouseReshape = { roofRise: 1, roofOverhang: 1, roofSweep: 1, roofSag: 1, age: 0 };

export function lookOf(time: TimeId): Pick<SceneLook, 'time' | 'sun' | 'turn' | 'power' | 'exposure' | 'fog' | 'dusk'> {
  const { sun, turn, fog, dusk } = LAB.times[time];
  return { time, sun, turn, power: 1, exposure: 1, fog, dusk };
}

const SCENE: SceneLook = {
  look: 'drusniel', palette: 'people', ...lookOf('morning'), rays: 0.5, snow: 0, flakes: 0, wet: 0, moss: 1, grime: 1, wear: 1,
  ground: 'grass', blades: 0.7, figure: true, wireframe: false
};
const VILLAGE: VillageLook = { people: 'village', houses: 16, spacing: 1, props: 0.6, folk: 24, greenery: 0.6, hills: LAB.peoples.village.hills, seed: 3 };

export function startProject(preset: string = LAB.app.startPreset): Project {
  return {
    mode: 'house', preset, custom: null, edits: NO_EDITS, reshape: AS_DESIGNED, level: 'near', site: null, scene: SCENE, village: VILLAGE, walls: exampleWalls(),
    changes: preset === LAB.app.startPreset ? { seed: LAB.app.startSeed } : {}
  };
}

/** The snow of the land a design comes from: its name begins with its people's. */
const snowOf = (preset: string): Climate => ({ snow: LAB.peoples[preset.split('-')[0] as PeopleId]?.climate?.snow ?? SCENE.snow });

/** The colours a project's scene is held in. Null leaves everything as it was built. */
export function paletteOf({ scene, mode, preset, village }: Pick<Project, 'scene' | 'mode' | 'preset' | 'village'>): Palette | null {
  if (scene.palette === 'built') return null;
  if (scene.palette !== 'people') return LAB.palettes[scene.palette];
  const people = mode === 'village' ? village.people : preset.split('-')[0] as PeopleId;
  return LAB.palettes[(LAB.peoples[people] ?? LAB.peoples.village).palette];
}

/** What the weather and the ground of a place decide about the scene. */
type Air = Partial<Pick<SceneLook, 'snow' | 'flakes' | 'time' | 'moss' | 'grime' | 'wear' | 'wet' | 'ground' | 'blades'>>;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The air of a people's land, or that of the place they were put in instead. */
function airOf({ snow, flakes, time }: Climate, site: HouseSite | null, own: GroundId = SCENE.ground): Air {
  const home = { ...(snow === undefined ? {} : { snow }), ...(flakes === undefined ? {} : { flakes }), ...(time === undefined ? {} : { time }), ground: own };
  if (!site) return home;
  const weather = siteWeather(site);
  const { ground, blades } = biomeOf(site);
  const share = (value: number): number => clamp(value, 0, 1);
  const more = (value: number): number => clamp(Math.round((1 + value) * 100) / 100, 0, 2);
  // Whoever paves their streets does so anywhere.
  return {
    ...home, snow: share(weather.snow), flakes: share(weather.flakes), wet: share(weather.wet), moss: more(weather.moss), grime: more(weather.grime), wear: more(weather.wear),
    ground: own === 'cobble' ? own : ground as GroundId, blades
  };
}

export const biomeOf = ({ biome }: HouseSite): (typeof HOUSE_BIOMES)[number] => HOUSE_BIOMES.find(({ id }) => id === biome) as (typeof HOUSE_BIOMES)[number];

/** Weather comes and goes with the land, unless somebody has set it themselves. */
function travel(scene: SceneLook, from: Air, to: Air): SceneLook {
  const [old, next] = [{ ...SCENE, ...from }, { ...SCENE, ...to }];
  const names = ['snow', 'flakes', 'wet', 'moss', 'grime', 'wear', 'ground', 'blades'] as const;
  return {
    ...scene,
    ...Object.fromEntries(names.filter((name) => scene[name] === old[name]).map((name) => [name, next[name]])),
    ...(scene.time === old.time && old.time !== next.time ? lookOf(next.time) : {})
  };
}

/** Where the houses on the stage come from. */
function homeOf({ mode, preset, village }: Project): readonly [Climate, GroundId?] {
  if (mode !== 'village') return [snowOf(preset)];
  const { climate = {}, ground } = LAB.peoples[village.people];
  return [climate, ground];
}

/** The same houses in another place, built and weathered as that place asks. Null takes them home. */
export function withSite(project: Project, site: HouseSite | null): Project {
  const next = normalizeHouseSite(site);
  const [climate, ground] = homeOf(project);
  return { ...project, site: next, scene: travel(project.scene, airOf(climate, project.site, ground), airOf(climate, next, ground)) };
}

/** Another people's village, on their ground and in their weather. */
export function withPeople(project: Project, people: PeopleId): Project {
  const { ground, climate, hills } = LAB.peoples[people];
  const { village, site } = project;
  const old = LAB.peoples[village.people];
  const air = airOf(climate ?? {}, site, ground);
  return {
    ...project, village: { ...village, people, hills: village.hills === LAB.peoples[village.people].hills ? hills : village.hills },
    scene: { ...travel(project.scene, airOf(old.climate ?? {}, site, old.ground), air), ground: air.ground ?? ground }
  };
}

/** Another design on the same stage. */
export function withPreset(project: Project, preset: string): Project {
  const scene = travel(project.scene, airOf(snowOf(project.preset), project.site), airOf(snowOf(preset), project.site));
  return { ...project, scene, mode: project.mode === 'walls' && project.walls.house ? 'walls' : 'house', preset, custom: null, changes: {}, edits: NO_EDITS, reshape: AS_DESIGNED, level: 'near' };
}

const madeOf = ({ changes, edits, reshape, level }: Project): string => JSON.stringify([changes, edits, reshape, level]);

/** The house as it was designed, in the light and the place it stands in. */
export function resetHouse(project: Project): Project {
  const { changes } = project.custom ? { changes: {} } : startProject(project.preset);
  return { ...project, changes, edits: NO_EDITS, reshape: AS_DESIGNED, level: 'near' };
}

export const isAltered = (project: Project): boolean => madeOf(project) !== madeOf(resetHouse(project));

/** Where the controls go back to on a double tap. */
export function startingPoint(project: Project): Project {
  const site = normalizeHouseSite(project.site && { biome: project.site.biome });
  return { ...project, site, changes: {}, edits: NO_EDITS, reshape: AS_DESIGNED, level: 'near', scene: { ...travel(SCENE, {}, site ? airOf({}, site) : {}), ...lookOf(project.scene.time) }, village: { ...VILLAGE, people: project.village.people, hills: LAB.peoples[project.village.people].hills }, walls: { ...project.walls, list: [], next: LAB.walls.look } };
}

/** Designs in their places, as many as somebody goes back and forth between. */
const MOST_BASES = 80;
const bases = new Map<string, HouseRecipe>();

export function baseRecipe({ preset, custom, site }: Project): HouseRecipe {
  if (custom) return normalizeHouseRecipe(custom);
  const key = `${preset}@${siteKey(site)}`;
  const base = bases.get(key) ?? labRecipe(preset, {}, site);
  bases.delete(key);
  bases.set(key, base);
  if (bases.size > MOST_BASES) bases.delete(bases.keys().next().value as string);
  return base;
}

/** The recipe before anything was pulled or added by hand. */
export function plainRecipe(project: Project): HouseRecipe {
  return normalizeHouseRecipe({ ...baseRecipe(project), ...project.changes });
}

/** A recipe from a file. What was added to it by hand can be changed further. */
export function withCustom(project: Project, recipe: HouseRecipeInput): Project {
  const { edits, ...custom } = recipe;
  return { ...project, custom, edits: edits ?? NO_EDITS };
}

const recipes = new WeakMap<Project, HouseRecipe>();

/** Worked out once for each project. */
export function recipeOf(project: Project): HouseRecipe {
  let recipe = recipes.get(project);
  if (!recipe) {
    recipe = builtRecipe(project);
    recipes.set(project, recipe);
  }
  return recipe;
}

const opened = new WeakMap<readonly WallPath[], { readonly key: readonly unknown[]; readonly cuts: readonly HouseCut[] }>();

/** What the paths do to the house, for whoever asks whether it is still the same. */
export const pathsInto = (project: Project): string => { const cuts = cutsOf(project); return cuts.length === 0 ? '' : JSON.stringify(cuts); };

/** The doorways that the paths among the walls open in the house. A stroke gives a new project many times a second, so they are kept. */
function cutsOf(project: Project): readonly HouseCut[] {
  const { mode, walls, preset, custom, changes, edits, site } = project;
  if (mode !== 'walls' || !walls.house || walls.paths.length === 0) return [];
  const key = [preset, custom, changes, edits, site];
  const known = opened.get(walls.paths);
  if (known && known.key.every((part, index) => part === key[index])) return known.cuts;
  const lines = walls.paths.map((path) => ({ width: path.width, points: wallLine(pathLine(path)) }));
  const cuts = pathCuts(plainRecipe(project), edits, lines);
  opened.set(walls.paths, { key, cuts });
  return cuts;
}

/** The edits of the house with what the paths do to it. */
function editsOf(project: Project): HouseEdits {
  const cuts = cutsOf(project);
  return cuts.length === 0 ? project.edits : { ...project.edits, cuts: [...(project.edits.cuts ?? []).filter(({ id }) => !cuts.some((cut) => cut.id === id)), ...cuts] };
}

function builtRecipe(project: Project): HouseRecipe {
  const edits = editsOf(project);
  const recipe = isEdited(edits) ? editHouse(plainRecipe(project), edits) : plainRecipe(project);
  const plain = Object.entries(AS_DESIGNED).every(([name, value]) => project.reshape[name as keyof HouseReshape] === value);
  return plain ? recipe : reshapeHouse(recipe, project.reshape);
}

export function isFreeForm(project: Project): boolean {
  return baseRecipe(project).composition.primitives.length > 0;
}

export function presetLabel({ preset, custom }: Project): string {
  return custom ? 'Opened recipe' : HOUSE_PRESETS.find(({ id }) => id === preset)?.label ?? preset;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Takes from `data` whatever fits the shape of `shape`: right names, right types. */
function fitted<T extends object>(shape: T, data: unknown): T {
  if (!isRecord(data)) return shape;
  return Object.fromEntries(Object.entries(shape).map(([key, value]) => {
    const given = data[key];
    const fits = typeof given === typeof value && (typeof given !== 'number' || Number.isFinite(given));
    return [key, fits ? given : value];
  })) as T;
}

/** A project from a file, a link or storage, which may hold anything. Throws when its recipe cannot be built. */
export function normalizeProject(data: unknown): Project {
  if (!isRecord(data)) throw new Error('This is not a house project.');
  const start = startProject();
  const custom = isRecord(data.custom) ? (data.custom as HouseRecipeInput) : null;
  const preset = typeof data.preset === 'string' && HOUSE_PRESETS.some(({ id }) => id === data.preset) ? data.preset : start.preset;
  const scene = fitted<SceneLook>({ ...SCENE, look: 'designed', palette: 'built' }, data.scene);
  const people = isRecord(data.village) ? data.village.people as PeopleId : VILLAGE.people;
  // A village from before the ground was uneven gets the land of its people.
  const village = fitted({ ...VILLAGE, hills: LAB.peoples[people]?.hills ?? VILLAGE.hills }, data.village);
  const reshape = fitted(AS_DESIGNED, data.reshape);
  const project: Project = {
    mode: MODES.find((mode) => mode === data.mode) ?? 'house',
    preset,
    custom,
    changes: isRecord(data.changes) ? (data.changes as HouseRecipeInput) : {},
    edits: normalizeHouseEdits(isRecord(data.edits) ? data.edits : null),
    reshape: Object.fromEntries(Object.entries(reshape).map(([name, value]) => {
      const [low, high] = HOUSE_RESHAPE_LIMITS[name as keyof HouseReshape];
      return [name, clamp(value, low, high)];
    })) as unknown as HouseReshape,
    site: normalizeHouseSite(data.site),
    level: data.level === 'street' || data.level === 'middle' || data.level === 'far' || data.level === 'shell' ? data.level : 'near',
    scene: {
      ...scene,
      look: Object.hasOwn(HOUSE_LOOKS, scene.look) ? scene.look : 'designed',
      palette: scene.palette === 'people' || Object.hasOwn(LAB.palettes, scene.palette) ? scene.palette : 'built',
      time: scene.time in LAB.times ? scene.time : SCENE.time,
      ground: scene.ground in LAB.grounds ? scene.ground : SCENE.ground,
      sun: clamp(scene.sun, 2, 88),
      blades: clamp(scene.blades, 0, 1),
      power: clamp(scene.power, 0, 3),
      exposure: clamp(scene.exposure, 0.2, 3),
      fog: clamp(scene.fog, 0, 1),
      rays: clamp(scene.rays, 0, 1),
      flakes: clamp(scene.flakes, 0, 1)
    },
    village: {
      ...village,
      people: village.people in LAB.peoples ? village.people : VILLAGE.people,
      houses: Math.round(clamp(village.houses, 4, 40)),
      spacing: clamp(village.spacing, 0.6, 2),
      props: clamp(village.props, 0, 1),
      folk: Math.round(clamp(village.folk, 0, 80)),
      greenery: clamp(village.greenery, 0, 1),
      hills: clamp(village.hills, 0, 1)
    },
    walls: normalizeWalls(data.walls)
  };
  const shown = recipeOf(project);
  return { ...project, custom: custom && withLastingEdits(custom, shown), changes: withLastingEdits(project.changes, shown) };
}
