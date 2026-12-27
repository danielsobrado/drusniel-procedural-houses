/** Edits by hand on the plan of a house: walls pulled out, and extensions added to it. Lengths are metres. */
export const EXTENSION_KINDS = Object.freeze(['wing', 'lean-to']);
export const EXTENSION_SIDES = Object.freeze(['front', 'back', 'left', 'right']);
export const STRETCHES = Object.freeze(['front', 'back', 'left', 'right', 'rise', 'wide', 'tall', 'x', 'z']);

const ID = /^[a-z][a-z0-9-]{0,40}$/;
const MOST = 12;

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
    for (const way of STRETCHES) if (given[way]) kept[way] = number(given[way], `Stretch of ${id}, ${way}`, -16, 16);
    if (Object.keys(kept).length > 0) stretches[name(id, 'The part that is stretched')] = Object.freeze(kept);
  }
  if (made.length === 0 && Object.keys(stretches).length === 0) return null;
  return Object.freeze({ stretches: Object.freeze(stretches), extensions: Object.freeze(made) });
}
