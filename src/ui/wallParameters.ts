import type { Project } from '../app/Project';
import { wallsOfExample } from '../app/walls';
import { LAB } from '../config/labConfig';
import { wallLook, withWallLook, WALL_LIMITS, WALL_STYLES, type Wall, type WallLook, type WallStyle } from '../library/walls/index';
import type { ChoiceControl, Control, ControlGroup, RangeControl } from './controls';
import { STONE_MATERIALS } from './materialOptions';

const OWN = 'own';
const SWATCHES: Readonly<Record<WallStyle, string>> = {
  'glade-sandstone': '#d09a62', 'rounded-fieldstone': '#a3937c', 'coursed-rubble': '#a49c89', 'soft-limestone-rubble': '#c6bfa9',
  ashlar: '#bf9a6c', 'random-rubble': '#85827d', 'dry-stone': '#74736f'
};

const EXAMPLES = new Map<string, string>();

const keyOf = ({ list, paths, terraces }: Project['walls']): string => JSON.stringify([list, paths, terraces]);

/** The example that stands untouched, if one does. */
function exampleOf(walls: Project['walls']): string {
  if (EXAMPLES.size === 0) for (const example of LAB.walls.examples) EXAMPLES.set(keyOf(wallsOfExample(example)), example.id);
  return EXAMPLES.get(keyOf(walls)) ?? '';
}

const withWalls = (project: Project, walls: Partial<Project['walls']>): Project => ({ ...project, walls: { ...project.walls, ...walls } });

/** Controls for the selected wall, or for the next one when none is selected. */
export function wallGroups(project: Project, selected: string | null): ControlGroup[] {
  const own = ({ walls }: Project): Wall | undefined => walls.list.find(({ id }) => id === selected) ?? walls.terraces.find(({ id }) => id === selected);
  const read = (from: Project): WallLook => {
    const wall = own(from);
    return wall ? wallLook(wall) : from.walls.next;
  };
  // The next wall follows the last choice, as a brush would.
  const write = (to: Project, look: Partial<WallLook>): Project => withWalls(to, {
    next: { ...to.walls.next, ...look },
    terraces: to.walls.terraces.map((terrace) => (terrace.id === selected ? withWallLook(terrace, { ...look, top: 'flat' }) : terrace)),
    list: own(to) ? to.walls.list.map((wall) => (wall.id === selected ? withWallLook(wall, look) : wall)) : to.walls.list
  });
  const size = (id: 'height' | 'thickness', label: string, step: number): RangeControl => {
    const [min, max] = WALL_LIMITS[id];
    return { type: 'range', id: `wall-${id}`, label, range: { min, max, step }, read: (from) => read(from)[id], write: (to, value) => write(to, { [id]: value }) };
  };
  const choice = (id: 'style' | 'top', label: string, type: ChoiceControl['type'], options: ChoiceControl['options']): Control =>
    ({ type, id: `wall-${id}`, label, options, read: (from) => read(from)[id], write: (to, value) => write(to, { [id]: value }) });
  const note = own(project) ? 'These change the selected wall.' : 'These hold for the next wall you draw. Tap a wall with Edit to change it.';
  return [
    { id: 'wall-stone', tab: 'look', label: own(project) ? 'Selected wall' : 'Next wall', note, controls: [choice('style', 'Stones', 'swatches', WALL_STYLES.map(({ id, label }) => ({ id, label, swatch: SWATCHES[id] })))] },
    {
      id: 'wall-scene', tab: 'look', label: 'Scene', controls: [
        {
          type: 'chips', id: 'wall-example', label: 'Start from', words: 'example castle ruin arcade clear', fixed: true,
          options: LAB.walls.examples.map(({ id, label }) => ({ id, label })),
          read: ({ walls }) => exampleOf(walls),
          write: (to, value) => {
            const found = LAB.walls.examples.find(({ id }) => id === value);
            return found ? { ...to, walls: wallsOfExample(found) } : to;
          }
        },
        { type: 'toggle', id: 'wall-house', label: 'House among them', read: ({ walls }) => walls.house, write: (to, value) => withWalls(to, { house: value }) }
      ]
    },
    { id: 'wall-size', tab: 'shape', label: 'Size', note, controls: [size('height', 'Height', 0.1), size('thickness', 'Thickness', 0.05)] },
    {
      id: 'wall-top', tab: 'shape', label: 'Top', controls: [choice('top', 'Top', 'chips', [
        { id: 'flat', label: 'Level' }, { id: 'irregular', label: 'Uneven' }, { id: 'crenellated', label: 'Battlements' }, { id: 'ruined', label: 'Ruined' }
      ])]
    },
    {
      id: 'wall-growth', tab: 'surface', label: 'Growth', controls: [
        { type: 'toggle', id: 'wall-ivy', label: 'Ivy and flowers', read: (from) => read(from).growth, write: (to, value) => write(to, { growth: value }) }
      ]
    },
    {
      id: 'wall-material', tab: 'material', label: 'Material', note, controls: [{
        type: 'swatches', id: 'wall-material', label: 'Material', words: 'texture brick stone',
        options: [{ id: OWN, label: 'Its own' }, ...STONE_MATERIALS],
        read: (from) => read(from).material ?? OWN,
        write: (to, value) => write(to, { material: value === OWN ? null : value })
      }]
    }
  ];
}
