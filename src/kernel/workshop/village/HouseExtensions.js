import { buildRoof } from './HouseRoof.js';
import { buildStorey, floorPlate, storeyHostId, storeyRoot } from './HouseStoreys.js';
import { blockStorey } from './HouseSketch.js';
import { OpeningNumbering, sideLength } from './HouseDesign.js';
import { clearOpenings } from './HouseOpeningPlaces.js';
import { buildStairs } from './HouseDetails.js';
import { boxFacades, facadePoint } from './HouseFacade.js';
import { editOpenings, TURNED } from './HouseOpeningEdits.js';
import { buildHousePosts } from './HousePosts.js';
import { layPosts, waysOut } from './PostLayout.js';

/** Away from the house, for each side: the axis, and which way. */
const WAYS = Object.freeze({ front: ['z', 1], back: ['z', -1], right: ['x', 1], left: ['x', -1] });
const OPPOSITE = Object.freeze({ front: 'back', back: 'front', left: 'right', right: 'left' });
/** How far the roof of an extension is let into the wall it ends at. */
const LET_IN = 0.03;
const LABELS = Object.freeze({ wing: 'Wing', 'lean-to': 'Lean-to' });

const middle = (box, axis) => (box[`${axis}0`] + box[`${axis}1`]) / 2;

/** The storeys that stand on one another from `host` up. */
export function storeyStack(storeys, host) {
  const stack = storeys.filter(({ id }) => id === host);
  for (;;) {
    const top = stack.at(-1);
    const next = top && storeys.find((storey) => !stack.includes(storey) && Math.abs(storey.box.y0 - top.box.y1) < 0.2
      && Math.abs(middle(storey.box, 'x') - middle(top.box, 'x')) < 0.5 && Math.abs(middle(storey.box, 'z') - middle(top.box, 'z')) < 0.8);
    if (!next) return stack;
    stack.push(next);
  }
}

/** The plan of an extension against the ground storey of its host. */
export function extensionBox(host, { side, at, width, depth }) {
  const [axis, way] = WAYS[side], along = axis === 'z' ? 'x' : 'z';
  const face = host[`${axis}${way > 0 ? 1 : 0}`], from = middle(host, along) + at - width / 2;
  return {
    [`${along}0`]: from, [`${along}1`]: from + width,
    [`${axis}0`]: way > 0 ? face : face - depth, [`${axis}1`]: way > 0 ? face + depth : face,
  };
}

/** How high the walls of an extension stand. */
export const wallTop = (stack, { kind, storeys, height }) => (kind === 'lean-to' ? stack[0].box.y0 + height : stack[Math.min(storeys, stack.length) - 1].box.y1);

/** How far a round wall draws back behind an extension, at the end of it that is farther from the middle. */
export function drawnBack({ round }, { at, width }) {
  return round ? round - Math.sqrt(Math.max(0, round ** 2 - (Math.abs(at) + width / 2) ** 2)) : 0;
}

/** The plan of an extension, carried on behind the face of a round wall until it meets the wall. */
function metBox(ground, extension) {
  const box = extensionBox(ground.box, extension), [axis, way] = WAYS[extension.side], near = `${axis}${way > 0 ? 0 : 1}`;
  return { ...box, [near]: box[near] - way * drawnBack(ground, extension) };
}

function storeysOf(stack, extension) {
  const { id, kind, side } = extension, floor = stack[0].box.y0, box = metBox(stack[0], extension), skip = [OPPOSITE[side]];
  const label = `${extension.posts && kind === 'wing' && extension.storeys === 1 ? 'Porch' : LABELS[kind]} ${id.match(/\d+$/)?.[0] ?? ''}`.trim();
  const open = extension.posts ? { open: true } : {};
  // Beside a house on a plinth it has one too, and its floor lies as high.
  const plinth = floor > 0.05 ? [{ id: `${id}-plinth`, label: `${label}, plinth`, plinth: true, wall: 'stone', ground: true, quoins: false, skip, box: { ...box, y0: 0, y1: floor } }] : [];
  if (kind === 'lean-to') return [...plinth, { id, label, ...open, wall: 'boards', ground: plinth.length === 0, roofed: true, skip, box: { ...box, y0: floor, y1: wallTop(stack, extension) } }];
  const own = stack.slice(0, extension.storeys);
  return [...plinth, ...own.map((storey, index) => ({
    id: index === 0 ? id : `${id}-${index === 1 ? 'upper' : 'top'}`,
    label: index === 0 ? label : `${label}, ${index === 1 ? 'upper storey' : 'top storey'}`,
    ...(index === 0 ? open : {}),
    wall: storey.wall, ground: index === 0 && plinth.length === 0, skip, roofed: index === own.length - 1,
    ...(storey.thickness ? { thickness: storey.thickness } : {}),
    ...(storey.dressing ? { dressing: storey.dressing } : {}),
    ...(storey.quoins === undefined ? {} : { quoins: storey.quoins }),
    ...(storey.plate ? { plate: storey.plate } : {}),
    ...(storey.openings ? { openings: storey.openings } : {}),
    frame: { spacing: storey.frame?.spacing ?? 2, braces: storey.frame?.braces ?? 'none' },
    box: { ...box, y0: storey.box.y0, y1: storey.box.y1 },
  }))];
}

const DOOR = Object.freeze({ width: 1, height: 1.8 });

/** A door of its own in the outer wall, and one row of windows on every wall, like those the house has. */
function addOpenings(numbering, all, { kind, side: outer, width }, arch, drawn) {
  const storeys = all.filter(({ plinth }) => !plinth), way = WAYS[outer][1];
  storeys.forEach((storey, index) => {
    if (storey.open) return;
    const height = storey.box.y1 - storey.box.y0;
    // To one side, so that a wide wall has room for a window beside it.
    // and clear of the thickness of a stone wall round the corner.
    const doorX = width > 2.6 ? (storey.wall === 'stone' ? 1 : 0.75) - width / 2 : 0;
    // An arch is as high as its middle only there.
    const arched = arch && kind === 'wing';
    if (index === 0) numbering.door(storey, outer, { centerX: doorX, ...DOOR, height: arched ? Math.max(DOOR.height, Math.min(2.15, height - 0.4)) : DOOR.height, arch: arched, label: 'Side door' });
    for (const side of ['front', 'back', 'right', 'left']) {
      if (storey.skip.includes(side)) continue;
      const avoid = index === 0 && side === outer ? [[doorX - 0.7, doorX + 0.7]] : [];
      if (drawn > 0 && side !== outer) {
        // Beside a round wall the first stretch of a flank lies behind the face of the house.
        const half = sideLength(storey, side) / 2, end = -way * TURNED[side];
        avoid.push(end > 0 ? [half - drawn - 0.2, half] : [-half, drawn + 0.2 - half]);
      }
      numbering.row(storey, side, kind === 'lean-to'
        ? { avoid, spacing: 2.6, bottom: 0.95, width: 0.6, height: 0.6, margin: 0.5 }
        : { avoid, spacing: 2.4, margin: 0.4, bottom: index === 0 ? Math.min(0.9, height * 0.38) : height * 0.27, width: index === 0 ? 0.7 : 0.85, height: Math.min(0.95, height * 0.4), arch: arch && index === 0 });
    }
  });
}

/** Posts for the open storey of an extension, clear of the doors behind it. */
function postsOf({ openings }, ground, extension) {
  const { id, side, width, depth } = extension, host = storeyHostId(ground, side);
  const doors = openings.filter(({ hostId, door, bottom }) => door && hostId === host && bottom < 0.6).map(({ centerX, width: size }) => ({ along: centerX * TURNED[side], width: size }));
  const posts = layPosts(width, depth, waysOut(doors, extension));
  if (!posts) throw new Error(`${id}: a door is in the way of its posts.`);
  return posts;
}

/** What its roof takes up, as a box: windows of the house keep out from behind it. */
const roofMass = (storeys, { rise }) => {
  const { box } = storeys.at(-1);
  return { ...box, y0: box.y1, y1: box.y1 + rise };
};

/**
 * A design with the extensions of its recipe. Everything the design had stays as it was, save for windows that an
 * extension would hide: those move along their wall, or go where there is no room for them.
 */
export function extendDesign(designed, recipe) {
  const openings = editOpenings(designed.storeys, designed.openings, recipe.edits), house = openings === designed.openings ? designed : { ...designed, openings };
  const wanted = recipe.edits?.extensions ?? [];
  const added = [];
  for (const extension of wanted) {
    const stack = storeyStack(house.storeys, extension.host);
    if (!stack[0]) throw new Error(`${extension.id}: this house has no storey called ${extension.host}.`);
    added.push({ extension, stack, storeys: storeysOf(stack, extension), posts: extension.posts ? postsOf(house, stack[0], extension) : null });
  }
  if (added.length === 0) return { house, added };
  const numbering = new OpeningNumbering(recipe);
  numbering.doors = house.openings.filter(({ door }) => door).length;
  numbering.windows = Math.max(0, ...house.openings.map(({ componentId }) => Number(/^window-(\d+)$/.exec(componentId)?.[1] ?? 0)));
  const arch = house.openings.some(({ hostId, door, rectangular }) => !door && !rectangular && hostId.startsWith('structure-main'));
  for (const { extension, stack, storeys } of added) addOpenings(numbering, storeys, extension, arch, drawnBack(stack[0], extension));
  const storeys = [...house.storeys, ...added.flatMap((entry) => entry.storeys)].filter(({ open }) => !open);
  const masses = added.map((entry) => roofMass(entry.storeys, entry.extension));
  return { house: { ...house, extended: storeys, openings: clearOpenings(storeys, [...house.openings, ...numbering.openings], masses) }, added };
}

/** How far into the house, from its wall, the slope of its roof has climbed to `ridge`: that is where a lower ridge ends. */
function runIn(kit, box, side, ridge) {
  const [axis, way] = WAYS[side], along = axis === 'z' ? 'x' : 'z', at = middle(box, along);
  const face = box[`${axis}${way > 0 ? 0 : 1}`];
  const over = (s) => Math.max(-Infinity, ...kit.roofs.map((roof) => roof.heightAt(...(axis === 'z' ? [at, face - way * s] : [face - way * s, at])) ?? -Infinity));
  if (over(0.02) === -Infinity) return 0;
  for (let s = 0; s < 6; s += 0.05) if (over(s + 0.02) >= ridge - 0.02) return s;
  return 0;
}

/** Steps from the ground to the door of an extension whose floor lies on a plinth. */
function stepsUp(kit, storey, { side }, resolved) {
  const door = resolved.get(storeyHostId(storey, side))?.find((opening) => opening.door), high = storey.box.y0;
  if (!door) return;
  const facade = boxFacades(storey.box)[side], steps = Math.max(2, Math.ceil(high / 0.2)), u = facade.length / 2 + door.centerX, long = steps * 0.28 + 0.12;
  const [low, top] = [facadePoint(facade, u, 0, long), facadePoint(facade, u, high, 0.02)];
  kit.within(storeyRoot(storey), () => buildStairs(kit, low, top, { width: door.width + 0.3, steps, material: 'stone' }));
}

/** Walls and roofs of the extensions, joined to the roofs that the house has by now. */
export function buildExtensions(kit, added, resolved) {
  for (const { extension, storeys, posts } of added) {
    if (posts) {
      const room = storeys[1];
      kit.within(storeyRoot(storeys.at(-1)), () => kit.lane(`${extension.id}-posts`, () => {
        buildHousePosts(kit, storeys[0].box, extension, posts, { room: Boolean(room), stone: room?.wall === 'stone' });
        if (room && !room.plate) floorPlate(kit, room.box, room.box.y0);
      }));
    }
    for (const storey of storeys) if (!storey.open) (kit.sketch ? blockStorey : buildStorey)(kit, storey, resolved);
    if (storeys[0].plinth) stepsUp(kit, storeys[1], extension, resolved);
    const top = storeys.at(-1), { box } = top, { side, rise } = extension, [axis, way] = WAYS[side];
    const overhang = Math.min(kit.recipe.roofOverhang, 0.45);
    kit.within(storeyRoot(top), () => {
      if (extension.kind === 'lean-to') {
        buildRoof(kit, { ...box, axis: axis === 'z' ? 'x' : 'z', flip: way > 0 === (axis === 'z'), wallTop: box.y1, rise, overhang, highOverhang: LET_IN, shed: true, sag: 0 }, { gableEnds: { start: 'boards', end: 'boards' } });
        return;
      }
      // The deck overhangs both ends alike, so the box stops that much before the place where the roof should end.
      const s = runIn(kit, box, side, box.y1 + rise) + LET_IN - overhang;
      const near = `${axis}${way > 0 ? 0 : 1}`;
      const open = way > 0 ? 'start' : 'end', gable = top.wall === 'boards' ? 'boards' : 'plaster';
      buildRoof(kit, { ...box, [near]: box[near] - way * s, axis, wallTop: box.y1, rise, overhang, sweep: 0.2 }, {
        gableEnds: { start: gable, end: gable, [open]: null }, gableFrame: top.wall === 'plaster',
      });
    });
  }
}
