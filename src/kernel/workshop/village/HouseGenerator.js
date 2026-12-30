import { resolveWorkshopOpeningLayout } from '../ProceduralWorkshopOpeningLayout.js';
import { buildExtensions, extendDesign, storeyStack } from './HouseExtensions.js';
import { footprintCentre, HouseKit, moveBy } from './HouseKit.js';
import { editOpenings } from './HouseOpeningEdits.js';
import { buildTradeEntrance } from './HouseTradeEntrance.js';
import { TILES_PER_ROOF } from './HouseRoof.js';
import { blockStorey, SketchKit } from './HouseSketch.js';
import { buildStorey, storeyHosts } from './HouseStoreys.js';
import { bakeryDesign } from './variants/Bakery.js';
import { barnDesign } from './variants/Barn.js';
import { chapelDesign } from './variants/Chapel.js';
import { cottageDesign } from './variants/Cottage.js';
import { deckTavernDesign } from './variants/DeckTavern.js';
import { farmhouseDesign } from './variants/Farmhouse.js';
import { generatedHouseDesign } from './variants/GeneratedHouse.js';
import { marketHallDesign } from './variants/MarketHall.js';
import { rowhouseDesign } from './variants/RowHouse.js';
import { shopDesign } from './variants/Shop.js';
import { smithyDesign } from './variants/Smithy.js';
import { tavernDesign } from './variants/Tavern.js';
import { townhouseDesign } from './variants/TownHouse.js';
import { warehouseDesign } from './variants/Warehouse.js';

const DESIGNS = Object.freeze({
  cottage: cottageDesign,
  tavern: tavernDesign,
  smithy: smithyDesign,
  townhouse: townhouseDesign,
  'deck-tavern': deckTavernDesign,
  generated: generatedHouseDesign,
  rowhouse: rowhouseDesign,
  shop: shopDesign,
  warehouse: warehouseDesign,
  farmhouse: farmhouseDesign,
  barn: barnDesign,
  bakery: bakeryDesign,
  chapel: chapelDesign,
  'market-hall': marketHallDesign,
});

function designFor(recipe) {
  const factory = DESIGNS[recipe.variant];
  if (!factory) throw new Error(`Unknown village house variant: ${recipe.variant}.`);
  return factory(recipe);
}

/**
 * The masses of a house in a few milliseconds: plain walls, the decks of its roofs, a dark panel for every opening.
 * They stand exactly where those of the finished house will.
 */
export function sketchVillageHouse(recipe) {
  const sets = emptySets();
  return buildVillageHouse(recipe, sets, new SketchKit(recipe, sets));
}

/** Boxes of the storeys as designed, `{ x0, x1, y0, y1, z0, z1 }`, before the house is put on its middle. */
export function houseStoreyBoxes(recipe) {
  return designFor(recipe).storeys.map(({ box }) => box);
}

/** Every opening as designed, with its number (`componentId`), its lasting name (`key`) and its wall. */
export function houseOpenings(recipe) {
  return extendDesign(designFor(recipe), recipe).house.openings;
}

/**
 * What an edit by hand has to know about a house without its extensions: its storeys, doors and windows, roofs and what
 * stands before its walls, in the frame of the finished house.
 */
export function houseFrame(recipe) {
  const { edits: _edits, ...rest } = recipe;
  const plain = { ...rest, ...(recipe.edits ? { edits: { ...recipe.edits, extensions: [] } } : {}) };
  const sets = emptySets(), kit = new SketchKit(plain, sets), house = designFor(plain);
  const facades = new Map(house.storeys.map((storey) => [storey.id, blockStorey(kit, storey, new Map())]));
  house.build(kit, { resolved: new Map(), facades });
  return { storeys: house.storeys, stack: storeyStack(house.storeys, 'structure-main'), openings: editOpenings(house.storeys, house.openings, plain.edits), facades, roofs: kit.roofs, solids: kit.solids, centre: footprintCentre(sets) };
}

const emptySets = () => ({ stone: [], mortar: [], wood: [], roof: [], metal: [], foliage: [], recess: [], glow: [] });

/**
 * Generate a timber-framed village house into the medieval pipeline's
 * material sets.
 *
 * Editable openings go through the same resolver as the manor's, so the
 * component editor's moves, resizes, duplicates and joined assemblies
 * regenerate the voids and inserts rather than dragging meshes over solid wall.
 */
export function buildVillageHouse(recipe, sets, kit = new HouseKit(recipe, sets)) {
  const { house, added } = extendDesign(designFor(recipe), recipe);
  const hosts = [...house.hosts, ...added.flatMap(({ storeys }) => storeys.filter(({ open }) => !open).flatMap((storey) => Object.values(storeyHosts(storey))))];
  const resolved = resolveWorkshopOpeningLayout(recipe, house.openings, hosts);
  const facades = new Map(house.storeys.map((storey) => [storey.id, (kit.sketch ? blockStorey : buildStorey)(kit, storey, resolved)]));
  house.build(kit, { resolved, facades });
  if (!kit.sketch) buildTradeEntrance(kit, house, resolved, facades);
  // An extension leaves the house where it stood.
  const centre = footprintCentre(sets);
  buildExtensions(kit, added, resolved);
  moveBy(sets, centre);
  return sets;
}

/**
 * Conservative masonry-and-tile estimate for the preflight budget.
 *
 * Bounded from the recipe's outer dimensions, not by re-running the design, so
 * it over-estimates: no design lays stone above 60% of its eave height, and at
 * most `TILES_PER_ROOF` × 2 tiles are laid before the rest of its roofs go plain.
 * Only the finest detail counts them: below it the largest house allowed lays
 * half the stones estimated here, which leaves room for its tiles.
 */
export function estimateVillageHouseParts(recipe) {
  const perimeter = 2 * (recipe.width + recipe.depth) + 8;
  const courses = Math.ceil(recipe.height * 0.65 / 0.28);
  const stones = Math.ceil(perimeter / 0.34) * courses + 260;
  const tiles = recipe.detail >= 3 ? TILES_PER_ROOF * 2 : 0;
  return stones + tiles;
}
