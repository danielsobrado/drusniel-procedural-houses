import { resolveWorkshopOpeningLayout } from '../ProceduralWorkshopOpeningLayout.js';
import { roundTowerDimensions } from '../ProceduralWorkshopTowerDimensions.js';
import { buildExtensions, extendDesign, storeyStack } from './HouseExtensions.js';
import { HouseKit } from './HouseKit.js';
import { blockStorey, SketchKit } from './HouseSketch.js';
import { storeyHosts } from './HouseStoreys.js';

/**
 * Towers and manors are built in one piece, not storey by storey. Here they are described as the storeys that a wing or a
 * lean-to stands against, so that the extensions of the village houses serve them too.
 */
const STOREY = 2.9;
/** Below the battlements of a tower. */
const CROWN = 0.6;
/** How far an extension is let into rough stones. */
const LET_IN = 0.05;

const plain = Object.freeze({ bottom: 0, door: false });

/** Storeys of equal height in a box, `structure-main` the lowest. */
function storeysIn(box, height, count, fields) {
  return Array.from({ length: count }, (_, index) => ({
    id: index === 0 ? 'structure-main' : `structure-level-${index + 1}`, label: index === 0 ? 'Main storey' : `Storey ${index + 1}`,
    ground: index === 0, ...fields, box: { ...box, y0: (height * index) / count, y1: (height * (index + 1)) / count },
  }));
}

const levels = (height) => Math.max(1, Math.round(height / STOREY));

function roundTower(recipe) {
  const { depth, radius } = roundTowerDimensions(recipe), out = radius + depth / 2 - LET_IN, height = recipe.height - CROWN;
  return {
    storeys: storeysIn({ x0: -out, x1: out, z0: -out, z1: out }, height, levels(height), { wall: 'stone', round: out, thick: Math.min(depth, out * 0.4) }),
    openings: recipe.windows ? [{ ...plain, centerX: 0, width: Math.min(1.45, recipe.width * 0.26), springHeight: 1.8, radius: 0.6, door: true, componentId: 'door-1' }, { ...plain, centerX: 0, bottom: recipe.height * 0.52, width: 0.55, springHeight: 0.72, radius: 0.275, componentId: 'window-1' }] : [],
    solids: [], roofs: [],
  };
}

function squareTower(recipe) {
  const depth = Math.max(2.8, Math.min(recipe.width * 0.82, recipe.depth * 2.3)), wall = Math.max(0.46, Math.min(0.82, recipe.depth * 0.34));
  const [x, z] = [(recipe.width + wall) / 2 - LET_IN, (depth + wall) / 2 - LET_IN], height = recipe.height - CROWN;
  return {
    storeys: storeysIn({ x0: -x, x1: x, z0: -z, z1: z }, height, levels(height), { wall: 'stone' }),
    openings: recipe.windows ? [{ ...plain, centerX: 0, width: Math.min(1.45, recipe.width * 0.27), springHeight: 1.85, radius: 0.7, door: true, componentId: 'door-1' }, { ...plain, centerX: 0, bottom: recipe.height * 0.54, width: 0.58, springHeight: 0.78, radius: 0.29, componentId: 'window-1' }] : [],
    solids: [], roofs: [],
  };
}

function manor(recipe, openings) {
  const { width, height } = recipe, depth = Math.max(3.2, Math.min(7.5, recipe.depth * 2.2)), over = recipe.roofOverhang;
  const rise = Math.min(5.4, Math.max(0.85, depth * 0.47 * recipe.roofScale)), side = recipe.towerSide === 'left' ? -1 : 1;
  const radius = Math.max(1.25, Math.min(2.15, width * 0.22)), [x, z] = [side * (width / 2 - radius * 0.42), depth * 0.32], reach = radius + over;
  const tower = recipe.towerSide === 'none' ? [] : [{ name: 'tower', x0: x - reach, x1: x + reach, z0: z - reach, z1: z + reach, y0: 0, y1: Math.min(13.2, height * 1.2) + rise * 1.4 }];
  return {
    storeys: storeysIn({ x0: -width / 2, x1: width / 2, z0: -depth / 2, z1: depth / 2 }, height, Math.max(2, Math.min(4, Math.round(height / 2.7))), { wall: 'plaster' }),
    openings, solids: tower,
    roofs: [{ heightAt: (u, v) => (Math.abs(u) > width / 2 + 0.04 || Math.abs(v) > depth / 2 + over ? null : height + rise * (1 - (2 * Math.abs(v)) / depth)) }],
  };
}

const BODIES = Object.freeze({ tower: roundTower, 'square-tower': squareTower, manor });

/** The archetypes that take extensions. */
export const takesExtensions = (archetype) => archetype === 'house' || Object.hasOwn(BODIES, archetype);

/** `openings`: those a manor has in its front, for the names of its windows. */
const bodyOf = (recipe, openings = []) => {
  const body = BODIES[recipe.archetype](recipe, openings);
  return { ...body, openings: body.openings.map((opening) => ({ ...opening, hostId: 'structure-main', key: opening.key ?? opening.componentId })) };
};

/** What an edit by hand has to know about it, in the same terms as `houseFrame` of a village house. */
export function bodyFrame(recipe, openings) {
  const { storeys, openings: holes, solids, roofs } = bodyOf(recipe, openings), kit = new SketchKit(recipe, emptySets());
  return { storeys, stack: storeyStack(storeys, 'structure-main'), openings: holes, facades: new Map(storeys.map((storey) => [storey.id, blockStorey(kit, storey, new Map())])), solids, roofs, centre: { x: 0, z: 0 } };
}

const emptySets = () => ({ stone: [], mortar: [], wood: [], roof: [], metal: [], foliage: [], recess: [], glow: [] });

/** Adds the wings and lean-tos of a tower or a manor to its material sets. */
export function buildBodyExtensions(recipe, sets, openings, kit = new HouseKit(recipe, sets)) {
  if (!recipe.edits?.extensions?.length) return sets;
  const body = bodyOf(recipe, openings), { house, added } = extendDesign(body, recipe);
  const hosts = added.flatMap(({ storeys }) => storeys.filter(({ open }) => !open).flatMap((storey) => Object.values(storeyHosts(storey)))), names = new Set(hosts.map(({ id }) => id));
  kit.roofs.push(...body.roofs);
  buildExtensions(kit, added, resolveWorkshopOpeningLayout(recipe, house.openings.filter(({ hostId }) => names.has(hostId)), hosts));
  return sets;
}

/** The masses of a tower or a manor with what was built on to it. */
export function sketchBody(recipe, openings) {
  const sets = emptySets(), kit = new SketchKit(recipe, sets), { storeys, solids } = bodyOf(recipe, openings);
  for (const storey of [...storeys, ...solids.map((box) => ({ id: box.name, wall: 'stone', box }))]) blockStorey(kit, storey, new Map());
  return buildBodyExtensions(recipe, sets, openings, kit);
}
