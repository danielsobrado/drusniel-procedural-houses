import { baseRecipe, isFreeForm, lookOf, recipeOf, withPeople, withSite, type Project, type SceneLook, type VillageLook } from '../app/Project';
import { LAB, type GroundId, type PeopleId, type TimeId } from '../config/labConfig';
import {
  HOUSE_BIOMES, HOUSE_LIMITS, HOUSE_RESHAPE_LIMITS, HOUSE_SITE_LIMITS, resizedHouse, withHouseMaterial,
  type HouseLevel, type HouseRecipe, type HouseReshape, type HouseSite
} from '../library/index';
import type { Control, ControlGroup, Option, Range, RangeControl, ToggleControl } from './controls';
import { HOUSE_LOOKS, type HouseLookId } from '../library/three/looks';
import { materialOptions } from './materialOptions';
import { wallGroups } from './wallParameters';

type NumberKey<T> = { [K in keyof T]-?: T[K] extends number ? K : never }[keyof T] & string;
type FlagKey<T> = { [K in keyof T]-?: T[K] extends boolean ? K : never }[keyof T] & string;

const AS_DESIGNED = 'as-designed';
const recipe = recipeOf;

const change = (project: Project, changes: Project['changes']): Project => ({ ...project, changes: { ...project.changes, ...changes } });

function size(id: NumberKey<HouseRecipe> & keyof typeof HOUSE_LIMITS, label: string, step: number, extra: Partial<RangeControl> = {}): RangeControl {
  const [min, max] = HOUSE_LIMITS[id];
  return {
    type: 'range', id, label, range: { min, max, step },
    read: (project) => recipe(project)[id],
    write: (project, value) => change(project, id === 'width' || id === 'depth' || id === 'height' ? resizedHouse(recipe(project), { [id]: value }) : { [id]: value }),
    ...extra
  };
}

function choice(id: 'style' | 'finish' | 'topStyle' | 'shape' | 'walls' | 'towerSide', label: string, options: readonly Option[], type: 'chips' | 'swatches' = 'chips'): Control {
  return { type, id, label, options, read: (project) => recipe(project)[id], write: (project, value) => change(project, { [id]: value }) };
}

function flag(id: FlagKey<HouseRecipe>, label: string): ToggleControl {
  return { type: 'toggle', id, label, read: (project) => recipe(project)[id], write: (project, value) => change(project, { [id]: value }) };
}

function look(id: NumberKey<SceneLook>, label: string, range: Range, extra: Partial<RangeControl> = {}): RangeControl {
  return {
    type: 'range', id: `scene-${id}`, label, range,
    read: ({ scene }) => scene[id],
    write: (project, value) => ({ ...project, scene: { ...project.scene, [id]: value } }),
    ...extra
  };
}

function lookFlag(id: FlagKey<SceneLook>, label: string): ToggleControl {
  return { type: 'toggle', id: `scene-${id}`, label, read: ({ scene }) => scene[id], write: (project, value) => ({ ...project, scene: { ...project.scene, [id]: value } }) };
}

function village(id: NumberKey<VillageLook>, label: string, range: Range, type: 'range' | 'number' = 'range'): RangeControl {
  return {
    type, id: `village-${id}`, label, range,
    read: (project) => project.village[id],
    write: (project, value) => ({ ...project, village: { ...project.village, [id]: value } })
  };
}

function reshape(id: keyof HouseReshape, label: string, words = ''): RangeControl {
  const [min, max] = HOUSE_RESHAPE_LIMITS[id];
  return {
    type: 'range', id: `reshape-${id}`, label, words, range: { min, max, step: 0.05 },
    read: (project) => project.reshape[id],
    write: (project, value) => ({ ...project, reshape: { ...project.reshape, [id]: value } })
  };
}

const SHARE: Range = { min: 0, max: 1, step: 0.01 };
const DOUBLE: Range = { min: 0, max: 2, step: 0.05 };

const seed: RangeControl = {
  type: 'number', id: 'seed', label: 'Seed', words: 'random dice variation', range: { min: 0, max: 99999, step: 1 },
  read: (project) => recipe(project).seed,
  write: (project, value) => change(project, { seed: value })
};

const STONES: readonly Option[] = [
  { id: 'granite', label: 'Granite', swatch: '#827e79' },
  { id: 'limestone', label: 'Limestone', swatch: '#c8bea4' },
  { id: 'sandstone', label: 'Sandstone', swatch: '#b98d5f' }
];
const FINISHES: readonly Option[] = [
  { id: 'limewash', label: 'Limewash', swatch: '#d5d1bd' },
  { id: 'ochre', label: 'Ochre', swatch: '#b7793f' },
  { id: 'rose', label: 'Rose', swatch: '#b9897b' },
  { id: 'masonry', label: 'Bare stone', swatch: '#8a857c' }
];
const ROOFS: readonly Option[] = [
  { id: 'terracotta', label: 'Clay tile', swatch: '#a75535' },
  { id: 'slate', label: 'Slate', swatch: '#48535a' }
];
const BATTLEMENTS: Option = { id: 'battlements', label: 'Battlements', swatch: '#77736c' };

function shapeControls(project: Project): Control[] {
  const { archetype } = recipe(project);
  const isHouse = archetype === 'house';
  const hasWalls = archetype !== 'prop';
  return [
    size('width', 'Width', 0.1),
    // On castle archetypes this number is a factor on the wall, not metres.
    size('depth', isHouse ? 'Depth' : 'Thickness', 0.1),
    size('height', isHouse ? 'Wall height' : 'Height', 0.1),
    ...(isHouse ? [choice('walls', 'Walls', [{ id: 'default', label: 'As built' }, { id: 'logs', label: 'Logs' }])] : []),
    ...(archetype === 'wall' ? [choice('shape', 'Profile', [{ id: 'classic', label: 'Straight' }, { id: 'stepped', label: 'Stepped' }, { id: 'tapered', label: 'Tapered' }])] : []),
    ...(archetype === 'manor' ? [choice('towerSide', 'Tower', [{ id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }, { id: 'none', label: 'None' }])] : []),
    ...(hasWalls ? [flag('windows', 'Windows'), flag('ivy', 'Ivy')] : [])
  ];
}

const DESIGN_ONLY = 'This design is made of several volumes. Pull its walls and ridges with Resize; its roofs and age change here.';

function houseGroups(project: Project): ControlGroup[] {
  const free = isFreeForm(project);
  const { archetype } = recipe(project);
  const isProp = !free && archetype === 'prop';
  const hasRoof = free || archetype === 'house' || archetype === 'manor' || archetype === 'tower' || archetype === 'square-tower';
  const own = !free && !isProp;
  const groups: ControlGroup[] = [
    { id: 'variation', tab: 'look', label: 'Variation', controls: [seed, size('irregularity', 'Irregularity', 0.01, { words: 'crooked hand made' })] }
  ];
  if (own) {
    groups.push({
      id: 'finish', tab: 'look', label: 'Finish', controls: [
        choice('finish', 'Walls', FINISHES, 'swatches'),
        choice('style', 'Stone', STONES, 'swatches'),
        choice('topStyle', 'Roof', archetype === 'house' || archetype === 'manor' ? ROOFS : [...ROOFS, BATTLEMENTS], 'swatches')
      ]
    });
  }
  groups.push(
    {
      id: 'detail', tab: 'look', label: 'Detail', folded: true,
      note: 'The library builds these levels for near, middle and far distances, one for the near houses of a street, and a shell for castles on the horizon.',
      controls: [
        {
          type: 'chips', id: 'level', label: 'Level shown', words: 'lod triangles distance', fixed: true,
          options: [{ id: 'near', label: 'Near' }, { id: 'street', label: 'Street' }, { id: 'middle', label: 'Middle' }, { id: 'far', label: 'Far' }, { id: 'shell', label: 'Shell' }],
          read: ({ level }) => level,
          write: (current, value) => ({ ...current, level: value as HouseLevel })
        },
        size('detail', 'Fineness', 1, { fixed: true, words: 'quality bevels shingles' }),
        lookFlag('wireframe', 'Wireframe')
      ]
    }
  );
  if (free) {
    groups.push({
      id: 'roofs', tab: 'shape', label: 'Roofs', note: DESIGN_ONLY,
      controls: [reshape('roofRise', 'Height', 'pitch steep'), reshape('roofOverhang', 'Overhang', 'eaves'), reshape('roofSweep', 'Sweep', 'curve bellcast'), reshape('roofSag', 'Sag', 'old ridge')]
    });
  } else {
    groups.push({ id: 'form', tab: 'shape', label: isProp ? 'Size' : 'Walls', controls: isProp ? shapeControls(project).slice(0, 3) : shapeControls(project) });
    if (hasRoof) {
      groups.push({
        id: 'roof', tab: 'shape', label: 'Roof', controls: archetype === 'house'
          ? [size('roofPitch', 'Pitch', 1, { words: 'steep degrees' }), size('roofOverhang', 'Overhang', 0.01, { words: 'eaves' })]
          : [size('roofScale', 'Height', 0.05), size('roofOverhang', 'Overhang', 0.01, { words: 'eaves' })]
      });
    }
  }
  groups.push({
    id: 'age', tab: 'surface', label: 'Age', controls: [
      ...(free ? [reshape('age', 'Older or newer', 'ruin weathered')] : []),
      size('weathering', 'Weathering', 0.01, { words: 'age stains chips' }),
      look('moss', 'Moss', DOUBLE), look('grime', 'Dirt and streaks', DOUBLE), look('wear', 'Cracks and worn edges', DOUBLE)
    ]
  });
  groups.push(...materialGroups(project));
  return groups;
}

function materialGroups(project: Project): ControlGroup[] {
  const families: readonly (readonly [string, string])[] = [['walls', 'Walls'], ['stone', 'Dressed stone'], ['wood', 'Timber'], ['roof', 'Roof'], ['metal', 'Ironwork']];
  return [{
    id: 'materials', tab: 'material', label: 'Materials',
    note: 'A material for every part of a kind. Use Paint to give one wall or roof its own.',
    controls: families.map(([family, label]): Control => {
      const base = baseRecipe(project);
      const ownOf = (from: HouseRecipe): string | null => from.materialDefaults[family] ?? (family === 'walls' ? from.materialDefaults.mortar : null) ?? null;
      return {
        type: 'swatches', id: `material-${family}`, label, words: 'texture material plaster brick thatch',
        options: [{ id: AS_DESIGNED, label: 'As designed' }, ...materialOptions(family, base)],
        read: (current) => {
          const id = ownOf(recipe(current));
          return id === null || id === ownOf(base) ? AS_DESIGNED : id;
        },
        write: (current, value) => {
          const next = withHouseMaterial({ ...recipe(current), materialLibrary: base.materialLibrary }, family, value === AS_DESIGNED ? ownOf(base) : value);
          return change(current, { materialDefaults: next.materialDefaults });
        }
      };
    })
  }];
}

/** Height, humidity and the sea are asked for once there is a biome. */
function siteGroup({ custom, mode, site }: Project): ControlGroup[] {
  if (mode === 'walls' || (custom && mode === 'house')) return [];
  const number = (id: keyof typeof HOUSE_SITE_LIMITS, label: string, step: number, words: string): RangeControl => {
    const [min, max] = HOUSE_SITE_LIMITS[id];
    return {
      type: 'range', id: `site-${id}`, label, words, fixed: true, range: { min, max, step },
      read: (project) => project.site?.[id] ?? min,
      write: (project, value) => (project.site ? withSite(project, { ...project.site, [id]: value }) : project)
    };
  };
  return [{
    id: 'site', tab: 'scene', label: 'Land and climate', note: 'Built as its people would build it there: roofs, feet, walls, wear and plants follow.',
    controls: [
      {
        type: 'chips', id: 'site-biome', label: 'Biome', fixed: true, words: 'biome azgaar climate region desert tundra forest taiga glacier wetland savanna',
        options: [{ id: AS_DESIGNED, label: 'At home' }, ...HOUSE_BIOMES.map(({ id, label }) => ({ id, label }))],
        read: (project) => project.site?.biome ?? AS_DESIGNED,
        write: (project, value) => withSite(project, value === AS_DESIGNED ? null : { biome: value as HouseSite['biome'] })
      },
      ...(site ? [
        number('height', 'Height, m', 50, 'mountain altitude'), number('humidity', 'Humidity', 0.01, 'rain dry damp'), number('sea', 'To the sea, km', 0.5, 'coast shore salt')
      ] : [])
    ]
  }];
}

const villageGroups = (): ControlGroup[] => [
  {
    id: 'people', tab: 'look', label: 'People', controls: [{
      type: 'chips', id: 'village-people', label: 'Whose village', words: 'realm race town',
      options: Object.entries(LAB.peoples).map(([id, { label }]) => ({ id, label })),
      read: (project) => project.village.people,
      write: (project, value) => withPeople(project, value as PeopleId)
    }]
  },
  { id: 'layout', tab: 'look', label: 'Layout', controls: [
    village('seed', 'Seed', { min: 0, max: 9999, step: 1 }, 'number'),
    village('houses', 'Houses', { min: 4, max: 40, step: 1 }),
    village('spacing', 'Spacing', { min: 0.6, max: 2, step: 0.05 }),
    village('props', 'Street furniture', SHARE),
    village('folk', 'People out', { min: 0, max: 80, step: 1 }),
    village('greenery', 'Trees and rocks', SHARE),
    village('hills', 'Uneven ground', SHARE)
  ] },
  wearGroup()
];

const stageGroups = (): ControlGroup[] => [
  {
    id: 'finish', tab: 'look', label: 'Finish', controls: [{
      type: 'chips', id: 'scene-look', label: 'Finish', words: 'style drusniel fantasy storybook miniature realistic street cosy treatment',
      options: Object.entries(HOUSE_LOOKS).map(([id, { label }]) => ({ id, label })),
      read: ({ scene }) => scene.look,
      write: (project, value) => ({ ...project, scene: { ...project.scene, look: value as HouseLookId } })
    }]
  },
  {
    id: 'palette', tab: 'look', label: 'Palette', controls: [{
      type: 'chips', id: 'scene-palette', label: 'Palette', words: 'colour color scheme paint plaster timber roof flowers meadow cohesive',
      options: [{ id: 'people', label: 'Of its people' }, { id: 'built', label: 'As built' }, ...Object.entries(LAB.palettes).map(([id, { label }]) => ({ id, label }))],
      read: ({ scene }) => scene.palette,
      write: (project, value) => ({ ...project, scene: { ...project.scene, palette: value as SceneLook['palette'] } })
    }]
  },
  {
    id: 'weather', tab: 'surface', label: 'Weather', controls: [look('snow', 'Snow', SHARE, { words: 'winter' }), look('flakes', 'Snowfall', SHARE, { words: 'winter weather' }), look('wet', 'Rain wet', SHARE, { words: 'puddles' })]
  },
  {
    id: 'ground', tab: 'scene', label: 'Ground', controls: [
      {
        type: 'swatches', id: 'scene-ground', label: 'Ground',
        options: Object.entries(LAB.grounds).map(([id, { label, color }]) => ({ id, label, swatch: color })),
        read: ({ scene }) => scene.ground,
        write: (project, value) => ({ ...project, scene: { ...project.scene, ground: value as GroundId } })
      },
      look('blades', 'Grass', SHARE)
    ]
  },
  { id: 'air', tab: 'scene', label: 'Air', controls: [look('fog', 'Fog', SHARE, { words: 'haze mist' })] },
  { id: 'scale', tab: 'scene', label: 'Scale', controls: [lookFlag('figure', 'Figure, 1.75 m')] },
  {
    id: 'time', tab: 'light', label: 'Time of day', controls: [{
      type: 'swatches', id: 'scene-time', label: 'Time of day',
      options: Object.entries(LAB.times).map(([id, { label, skyTop, skyLow }]) => ({ id, label, swatch: `linear-gradient(${skyTop}, ${skyLow})` })),
      read: ({ scene }) => scene.time,
      write: (project, value) => ({ ...project, scene: { ...project.scene, ...lookOf(value as TimeId) } })
    }]
  },
  {
    id: 'sun', tab: 'light', label: 'Sun', controls: [
      look('turn', 'Direction', { min: -180, max: 180, step: 1 }),
      look('sun', 'Height', { min: 2, max: 88, step: 1 }),
      look('power', 'Strength', { min: 0, max: 2, step: 0.05 }),
      look('rays', 'Sunbeams indoors', SHARE, { words: 'god rays shafts dust light' })
    ]
  },
  { id: 'lamps', tab: 'light', label: 'Windows and lamps', controls: [look('dusk', 'Lit', SHARE, { words: 'glow night lantern' })] },
  { id: 'picture', tab: 'light', label: 'Picture', folded: true, controls: [look('exposure', 'Exposure', { min: 0.4, max: 2, step: 0.05 })] }
];

const wearGroup = (): ControlGroup => ({
  id: 'wear', tab: 'surface', label: 'Wear', controls: [look('moss', 'Moss', DOUBLE), look('grime', 'Dirt and streaks', DOUBLE), look('wear', 'Cracks and worn edges', DOUBLE)]
});

/** Every group that applies to what is on stage. */
export function controlGroups(project: Project, selectedWall: string | null): ControlGroup[] {
  const own = { house: () => houseGroups(project), village: villageGroups, walls: () => [...wallGroups(project, selectedWall), wearGroup()] }[project.mode]();
  return [...own, ...siteGroup(project), ...stageGroups()];
}
