/** Edits by hand on the plan of a house: walls pulled out, and extensions added to it. Lengths are metres. */
export const EXTENSION_KINDS = Object.freeze(['wing', 'lean-to']);
export const EXTENSION_SIDES = Object.freeze(['front', 'back', 'left', 'right']);
export const STRETCHES = Object.freeze(['front', 'back', 'left', 'right', 'rise', 'wide', 'tall', 'x', 'z', 'turn']);

const ID = /^[a-z][a-z0-9-]{0,40}$/;
const OPENING = /^[a-z][a-z0-9-]{0,63}\/[a-z][a-z0-9-]{0,79}$/;
const MOST = 12;
const MOST_CUTS = 40;

function number(value, field, low, high) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) throw new Error(`${field} must be from ${low} to ${high} metres.`);
  return value;
}

function choice(value, field, choices) {
  if (!choices.includes(value)) throw new Error(`${field} must be one of ${choices.join(', ')}.`);
  return value;
}

function name(value, field) {
  if (typeof value !== 'string' || !ID.test(value)) throw new Error(`${field} must be a lowercase name.`);
  return value;
}

const record = (value, field) => {
  if (value === undefined) return {};
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${field} must be an object.`);
  return value;
};

function extension(input) {
  const source = record(input, 'An extension');
  const id = name(source.id, 'The id of an extension');
  return Object.freeze({
    id,
    kind: choice(source.kind, `${id}: kind`, EXTENSION_KINDS),
    host: name(source.host, `${id}: host`),
    side: choice(source.side, `${id}: side`, EXTENSION_SIDES),
    at: number(source.at, `${id}: at`, -32, 32),
    width: number(source.width, `${id}: width`, 1.5, 16),
    depth: number(source.depth, `${id}: depth`, 1.5, 16),
    rise: number(source.rise, `${id}: rise`, 0.2, 8),
    /** The low wall of a lean-to. A wing has the walls of its house. */
    height: number(source.height ?? 2, `${id}: height`, 1.6, 4),
    storeys: number(source.storeys ?? 1, `${id}: storeys`, 1, 4),
    /** Its lowest storey is open and stands on posts. */
    ...(source.posts === true ? { posts: true } : {}),
  });
}

/** A door or an archway that a path cuts into a wall. `at` is its middle along the wall, as for an extension. */
function cut(input) {
  const source = record(input, 'A cut');
  const id = name(source.id, 'The id of a cut');
  return Object.freeze({
    id, host: name(source.host, `${id}: host`), side: choice(source.side, `${id}: side`, EXTENSION_SIDES), kind: choice(source.kind, `${id}: kind`, ['door', 'arch']),
    at: number(source.at, `${id}: at`, -32, 32), width: number(source.width, `${id}: width`, 0.6, 5), height: number(source.height, `${id}: height`, 1.4, 5),
  });
}

/** How far a window or a door was moved from where it was designed, and how much larger it was made. By the part it is in and its lasting name. */
function openingEdits(input) {
  const kept = {};
  const given = record(input, 'Moved openings');
  for (const id of Object.keys(given).sort()) {
    if (!OPENING.test(id)) throw new Error('A moved opening is named by its part and its own name.');
    const edit = record(given[id], id);
    const [along, up, wide, tall] = ['along', 'up', 'wide', 'tall'].map((way) => number(edit[way] ?? 0, `${id}, ${way}`, -32, 32));
    if (along || up || wide || tall) kept[id] = Object.freeze({ along, up, wide, tall });
  }
  return kept;
}

/** Checks edits. Null when there are none, so that a house without any keeps the recipe it always had. */
export function normalizeHouseEdits(input) {
  const source = record(input ?? {}, 'House edits');
  const extensions = source.extensions ?? [];
  if (!Array.isArray(extensions) || extensions.length > MOST) throw new Error(`House edits hold at most ${MOST} extensions.`);
  const made = extensions.map(extension);
  if (new Set(made.map(({ id }) => id)).size !== made.length) throw new Error('Two extensions have the same id.');
  const stretches = {};
  for (const id of Object.keys(record(source.stretches, 'Stretches')).sort()) {
    const given = record(source.stretches[id], `Stretch of ${id}`);
    const kept = {};
    for (const way of STRETCHES) if (given[way]) kept[way] = way === 'turn' ? number(given[way], `Stretch of ${id}, ${way}`, -180, 180) : number(given[way], `Stretch of ${id}, ${way}`, -16, 16);
    if (Object.keys(kept).length > 0) stretches[name(id, 'The part that is stretched')] = Object.freeze(kept);
  }
  const openings = openingEdits(source.openings);
  const cuts = source.cuts ?? [];
  if (!Array.isArray(cuts) || cuts.length > MOST_CUTS) throw new Error(`House edits hold at most ${MOST_CUTS} cuts.`);
  const [moved, passed] = [Object.keys(openings).length > 0, cuts.length > 0];
  if (made.length === 0 && Object.keys(stretches).length === 0 && !moved && !passed) return null;
  // A house without them keeps the recipe it had before there were any.
  return Object.freeze({
    stretches: Object.freeze(stretches), extensions: Object.freeze(made),
    ...(moved ? { openings: Object.freeze(openings) } : {}), ...(passed ? { cuts: Object.freeze(cuts.map(cut)) } : {}),
  });
}
