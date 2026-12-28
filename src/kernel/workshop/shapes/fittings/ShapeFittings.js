import { shapeChoice, shapeCommon, shapeNumber } from '../ShapeValidation.js';
import { placeShapePoint } from '../ShapePaths.js';
import { noteFire, noteFlue } from '../../OpenHouseMode.js';
import { FittingClay, FITTING_FAMILIES } from './FittingClay.js';
import { CROSSINGS } from './crossings.js';
import { BOGLAND } from './bogland.js';
import { CAMP } from './camp.js';
import { WARCRAFT } from './warcraft.js';
import { LAIR } from './lair.js';
import { BEASTS } from './beasts.js';
import { DEN } from './den.js';
import { TREES } from './trees.js';

/** Everything that can be set down round houses, by name: how it is built, and what it can be told. */
export const FITTINGS = Object.freeze({ ...CROSSINGS, ...BOGLAND, ...CAMP, ...WARCRAFT, ...LAIR, ...BEASTS, ...TREES, ...DEN });
/** Fittings in one group, and points in one line. */
const MOST = 160, LONGEST = 48, REACH = 96;

const place = (value, field) => {
  if (!Array.isArray(value) || value.length !== 2) throw new Error(`${field} needs two numbers.`);
  return Object.freeze(value.map((v) => shapeNumber(v, field, 0, -REACH, REACH)));
};

/** Linear light of a colour written as #rrggbb. */
function colorOf(value, field) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${field} must be written as #rrggbb.`);
  return [1, 3, 5].map((i) => (parseInt(value.slice(i, i + 2), 16) / 255) ** 2.2);
}

function normalizeItem(source, index) {
  const kind = FITTINGS[source?.is];
  if (!kind) throw new Error(`Unknown fitting: ${source?.is}.`);
  const field = `Fitting ${index + 1} (${source.is})`;
  const known = new Set(['is', 'at', 'to', 'y', 'turn', 'size', 'points', 'color', ...Object.keys(kind.numbers), ...Object.keys(kind.choices ?? {}), ...Object.keys(kind.lists ?? {})]);
  for (const key of Object.keys(source)) if (!known.has(key)) throw new Error(`${field} knows no ${key}.`);
  if ((source.points?.length ?? 0) > LONGEST) throw new Error(`${field} has more than ${LONGEST} points.`);
  if (source.color !== undefined) colorOf(source.color, `${field} color`);
  return Object.freeze({
    is: source.is,
    at: place(source.at ?? [0, 0], `${field} place`),
    ...(source.to ? { to: place(source.to, `${field} end`) } : {}),
    ...(source.points ? { points: Object.freeze(source.points.map((point) => place(point, `${field} point`))) } : {}),
    y: shapeNumber(source.y, `${field} height`, 0, -4, 32),
    turn: shapeNumber(source.turn, `${field} turn`, 0, -360, 360),
    size: shapeNumber(source.size, `${field} size`, 1, 0.1, 6),
    ...(source.color ? { color: source.color } : {}),
    ...Object.fromEntries(Object.entries(kind.numbers).flatMap(([key, [usual, low, high]]) => (source[key] === undefined ? [] : [[key, shapeNumber(source[key], `${field} ${key}`, usual, low, high)]]))),
    ...Object.fromEntries(Object.entries(kind.choices ?? {}).flatMap(([key, choices]) => (source[key] === undefined ? [] : [[key, shapeChoice(source[key], `${field} ${key}`, choices[0], choices)]]))),
    ...Object.fromEntries(Object.keys(kind.lists ?? {}).flatMap((key) => (source[key] === undefined ? [] : [[key, source[key]]])))
  });
}

/** `{ kind: 'fittings', items: [{ is: 'cauldron', at: [x, z], turn, … }] }`: any number of things that stand about, as one shape. */
export function normalizeShapeFittings(source) {
  const { items } = source;
  if (!Array.isArray(items) || items.length < 1 || items.length > MOST) throw new Error(`Fittings need from 1 to ${MOST} items.`);
  return Object.freeze({ ...shapeCommon(source), kind: 'fittings', items: Object.freeze(items.map(normalizeItem)) });
}

export function planShapeFittings(primitive) {
  const spots = primitive.items.flatMap(({ at, to, points = [] }) => [at, ...(to ? [to] : []), ...points]).map((point) => placeShapePoint(primitive, point));
  const [xs, zs] = [spots.map(([x]) => x), spots.map(([, z]) => z)];
  return {
    id: primitive.id,
    primitive,
    boundary: [],
    neighbors: [],
    bounds: { min: [Math.min(...xs) - 2, Math.min(...zs) - 2], max: [Math.max(...xs) + 2, Math.max(...zs) + 2] },
    regions: FITTING_FAMILIES.map((family) => ({
      id: `${primitive.id}:${family}`, primitiveId: primitive.id, componentId: primitive.id, label: `${primitive.label} · ${family}`,
      family: { inserts: 'wood', trim: 'stone' }[family] ?? family, connected: true
    })),
    rpg: { collisionSlabs: [], walkableFloors: [], roomBoundaries: [], portals: [], foundationContacts: [], stairSockets: [], coverSurfaces: [] }
  };
}

export function buildShapeFittings({ primitive }, meshes, recipe) {
  primitive.items.forEach((source, index) => {
    const kind = FITTINGS[source.is];
    const item = {
      points: [], to: source.at, ...Object.fromEntries(Object.entries(kind.numbers).map(([key, [usual]]) => [key, usual])),
      ...Object.fromEntries(Object.entries(kind.choices ?? {}).map(([key, [usual]]) => [key, usual])),
      ...source, key: `${source.is}:${index}`,
      ...Object.fromEntries(Object.entries(kind.lists ?? {}).map(([key, read]) => [key, read(source[key])])),
      ...(kind.color ? { [kind.color]: colorOf(source.color) } : {})
    };
    const clay = new FittingClay(meshes, primitive, item, recipe.seed);
    clay.burns = (spot, size, { smoke = 0, open = true, color = null } = {}) => noteFire(...clay.world(spot), { size: size * item.size, smoke, open, color });
    clay.smokes = (spot, smoke) => noteFire(...clay.world(spot), { size: 0, smoke, open: false, color: null });
    clay.flue = (spot) => { const [x, y, z] = clay.world(spot); noteFlue(x, z, y); };
    kind.build(clay, item);
  });
}
