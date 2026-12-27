import { buildRoof } from './HouseRoof.js';
import { buildStorey, storeyRoot } from './HouseStoreys.js';
import { blockStorey } from './HouseSketch.js';
import { OpeningNumbering } from './HouseDesign.js';
import { clearOpenings } from './HouseOpeningPlaces.js';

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
export const wallTop = (stack, { kind, storeys, height }) => (kind === 'lean-to' ? height : stack[Math.min(storeys, stack.length) - 1].box.y1);

function storeysOf(stack, extension) {
  const { id, kind, side } = extension, box = extensionBox(stack[0].box, extension), skip = [OPPOSITE[side]];
  const label = `${LABELS[kind]} ${id.match(/\d+$/)?.[0] ?? ''}`.trim();
  if (kind === 'lean-to') return [{ id, label, wall: 'boards', ground: true, roofed: true, skip, box: { ...box, y0: 0, y1: wallTop(stack, extension) } }];
  const own = stack.slice(0, extension.storeys);
  return own.map((storey, index) => ({
    id: index === 0 ? id : `${id}-${index === 1 ? 'upper' : 'top'}`,
    label: index === 0 ? label : `${label}, ${index === 1 ? 'upper storey' : 'top storey'}`,
    wall: storey.wall, ground: index === 0, skip, roofed: index === own.length - 1,
    ...(storey.thickness ? { thickness: storey.thickness } : {}),
    ...(storey.quoins === undefined ? {} : { quoins: storey.quoins }),
    ...(storey.plate ? { plate: storey.plate } : {}),
    ...(storey.openings ? { openings: storey.openings } : {}),
    frame: { spacing: storey.frame?.spacing ?? 2, braces: storey.frame?.braces ?? 'none' },
    box: { ...box, y0: storey.box.y0, y1: storey.box.y1 },
  }));
}

const DOOR = Object.freeze({ width: 0.9, height: 1.8 });

/** A door of its own in the outer wall, and one row of windows on every wall, like those the house has. */
function addOpenings(numbering, storeys, { kind, side: outer, width }, arch) {
  storeys.forEach((storey, index) => {
    const height = storey.box.y1 - storey.box.y0;
    // To one side, so that a wide wall has room for a window beside it.
    const doorX = width > 2.6 ? 0.75 - width / 2 : 0;
    if (index === 0) numbering.door(storey, outer, { centerX: doorX, ...DOOR, arch: arch && kind === 'wing', label: 'Side door' });
    for (const side of ['front', 'back', 'right', 'left']) {
      if (storey.skip.includes(side)) continue;
      const avoid = index === 0 && side === outer ? [[doorX - 0.7, doorX + 0.7]] : [];
      numbering.row(storey, side, kind === 'lean-to'
        ? { avoid, spacing: 2.6, bottom: 0.95, width: 0.6, height: 0.6, margin: 0.5 }
        : { avoid, spacing: 2.4, margin: 0.4, bottom: index === 0 ? Math.min(0.9, height * 0.38) : height * 0.27, width: index === 0 ? 0.7 : 0.85, height: Math.min(0.95, height * 0.4), arch: arch && index === 0 });
    }
  });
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
export function extendDesign(house, recipe) {
  const wanted = recipe.edits?.extensions ?? [];
  const added = [];
  for (const extension of wanted) {
    const stack = storeyStack(house.storeys, extension.host);
    if (!stack[0]?.ground) throw new Error(`${extension.id}: this house has no ground storey called ${extension.host}.`);
    added.push({ extension, stack, storeys: storeysOf(stack, extension) });
  }
  if (added.length === 0) return { house, added };
  const numbering = new OpeningNumbering(recipe);
  numbering.doors = house.openings.filter(({ door }) => door).length;
  numbering.windows = Math.max(0, ...house.openings.map(({ componentId }) => Number(/^window-(\d+)$/.exec(componentId)?.[1] ?? 0)));
  const arch = house.openings.some(({ hostId, door, rectangular }) => !door && !rectangular && hostId.startsWith('structure-main'));
  for (const { extension, storeys } of added) addOpenings(numbering, storeys, extension, arch);
  const storeys = [...house.storeys, ...added.flatMap((entry) => entry.storeys)];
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

/** Walls and roofs of the extensions, joined to the roofs that the house has by now. */
export function buildExtensions(kit, added, resolved) {
  for (const { extension, storeys } of added) {
    for (const storey of storeys) (kit.sketch ? blockStorey : buildStorey)(kit, storey, resolved);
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
      const open = way > 0 ? 'start' : 'end';
      buildRoof(kit, { ...box, [near]: box[near] - way * s, axis, wallTop: box.y1, rise, overhang, sweep: 0.2 }, {
        gableEnds: { start: 'plaster', end: 'plaster', [open]: null }, gableFrame: top.wall === 'plaster',
      });
    });
  }
}
