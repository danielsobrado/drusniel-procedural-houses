import { normalizeHouseRecipe, type HouseRecipe } from '../HouseRecipe';
import { isEdited, normalizeHouseEdits, RULES, snap, type ExtensionKind, type HouseEdits, type HouseEditsInput, type HouseExtension, type HouseSide } from './edits';
import { hostsOf, volumesOf, wallLength, type Host, type Volume } from './hosts';
import { fitExtension, narrowest, plainExtension } from './rules';
import { isRound, groundRefusal, regrounded, withoutBlind } from './groundEdits';
import { openedVolumes } from './openings';
import { extensionVolume, follow, refusal, stretchVolume, uncovered } from './shapeEdits';

/** The front wing of the L-shaped cottage, the one wing of a village design that can be pulled. */
export const COTTAGE_WING = 'structure-wing';
export const hasOwnWing = ({ archetype, variant, composition }: HouseRecipe): boolean => archetype === 'house' && variant === 'cottage' && composition.primitives.length === 0;

/** A house whose walls are pulled, with the parts its extensions will stand against. */
export interface Stretched {
  readonly recipe: HouseRecipe;
  readonly hosts: readonly Host[];
}

export function stretched(recipe: HouseRecipe, edits: HouseEdits): Stretched {
  if (volumesOf(recipe).length === 0) {
    const { edits: _own, ...rest } = recipe;
    const { [COTTAGE_WING]: wing } = edits.stretches;
    const { openings, cuts } = edits;
    const own = hasOwnWing(recipe) && wing ? { [COTTAGE_WING]: wing } : null;
    const plain = own || openings || cuts ? normalizeHouseRecipe({ ...rest, edits: { stretches: own ?? {}, extensions: [], ...(openings ? { openings } : {}), ...(cuts ? { cuts } : {}) } }) : rest;
    return { recipe: plain, hosts: hostsOf(plain).hosts };
  }
  let primitives = volumesOf(recipe);
  for (const [id, stretch] of Object.entries(edits.stretches)) {
    const volume = primitives.find((entry) => entry.id === id && entry.kind === 'curved-volume');
    if (!volume) continue;
    if (volume.footprint.family === 'rounded' && !refusal(volume, primitives, stretch)) primitives = primitives.map((entry) => (entry === volume ? stretchVolume(volume, stretch) : follow(entry, volume, stretch)));
    if (!isRound(volume) && !stretch.x && !stretch.z && !stretch.turn) continue;
    const ground = regrounded(primitives, primitives.find((entry) => entry.id === id)!, stretch);
    if (!groundRefusal(withoutBlind(ground, volumesOf(recipe)), id, volumesOf(recipe))) primitives = ground;
  }
  if (Object.values(edits.stretches).some(({ x, z, wide, turn }) => x || z || wide || turn)) primitives = withoutBlind(primitives, volumesOf(recipe));
  primitives = openedVolumes(primitives, edits);
  const pulled = primitives === recipe.composition.primitives ? recipe : normalizeHouseRecipe({ ...recipe, composition: { ...recipe.composition, primitives } });
  return { recipe: pulled, hosts: hostsOf(pulled).hosts };
}

/** Extensions as they can be built, in their order: one that no longer fits moves or shrinks, and stays out where there is no room. */
export function settled(hosts: readonly Host[], extensions: readonly HouseExtension[]): HouseExtension[] {
  const placed: HouseExtension[] = [];
  for (const extension of extensions) {
    const host = hosts.find(({ id }) => id === extension.host);
    const fitted = host && fitExtension(host, extension, placed).extension;
    if (fitted) placed.push(fitted);
  }
  return placed;
}

/**
 * The recipe of a house with walls pulled and extensions added. Give it the recipe as designed and every edit each time:
 * an extension that has to give way to a narrower house gets its own size back when the house does.
 */
export function editHouse(recipe: HouseRecipe, input: HouseEditsInput): HouseRecipe {
  const edits = normalizeHouseEdits(input);
  if (!isEdited(edits)) return recipe;
  const { recipe: pulled, hosts } = stretched(recipe, edits);
  const extensions = settled(hosts, edits.extensions);
  const volumes = volumesOf(pulled);
  if (volumes.length === 0) return normalizeHouseRecipe({ ...pulled, edits: { ...pulled.edits, stretches: pulled.edits?.stretches ?? {}, extensions } });
  if (extensions.length === 0) return pulled;
  const known = new Map(hosts.map((host) => [host.id, host]));
  const primitives: Volume[] = [
    ...volumes.map((volume) => { const host = known.get(volume.id); return host ? uncovered(volume, host, extensions) : volume; }),
    ...extensions.map((extension) => extensionVolume(volumes.find(({ id }) => id === extension.host)!, known.get(extension.host)!, extension))
  ];
  return normalizeHouseRecipe({ ...pulled, composition: { ...pulled.composition, primitives } });
}

/** An edit that was tried: the edits after it, or why there is no room. */
export interface Tried {
  readonly edits: HouseEdits;
  /** The extension it is about, when it stands. */
  readonly id: string | null;
  readonly conflict: string | null;
}

/** The middle of the first door in a wall, for a porch to stand before; the middle of the wall without one. */
const doorOn = (host: Host, side: HouseSide): number => snap(host.openings.find((opening) => opening.door && opening.side === side && opening.y0 < 0.6)?.along ?? 0);

function freeName(recipe: HouseRecipe, { extensions }: HouseEdits, kind: ExtensionKind): string {
  const taken = new Set([...extensions.map(({ id }) => id), ...volumesOf(recipe).map(({ id }) => id)]);
  for (let index = 1; ; index += 1) if (!taken.has(`${kind}-${index}`)) return `${kind}-${index}`;
}

/** Adds a wing or a lean-to of the usual size: on `side`, or on the wall with the most room for it. With `posts` it is open, and may stand over the front door. */
export function addExtension(recipe: HouseRecipe, input: HouseEditsInput, kind: ExtensionKind, side?: HouseSide, part?: string, posts = false): Tried {
  const edits = normalizeHouseEdits(input);
  const { hosts, recipe: pulled } = stretched(recipe, edits);
  if (hosts.length === 0) return { edits, id: null, conflict: hostsOf(pulled).reason };
  if (edits.extensions.length >= RULES.most) return { edits, id: null, conflict: `A house takes at most ${RULES.most} extensions.` };
  const id = freeName(recipe, edits, kind);
  const standing = settled(hosts, edits.extensions);
  const conflicts: string[] = [];
  const options = hosts.filter((host) => !part || host.id === part).flatMap((host) => (side ? [side] : host.sides).map((wall) => {
    const plain = plainExtension(host, kind, wall, id);
    const asked = posts ? { ...plain, ...(kind === 'wing' ? { depth: RULES.porch.depth, width: Math.max(narrowest(host, kind), Math.min(plain.width, RULES.porch.width)) } : { height: RULES.kinds['lean-to'].open }), posts: true as const, at: kind === 'wing' ? doorOn(host, wall) : 0 } : plain;
    const fitted = fitExtension(host, asked, standing);
    if (fitted.conflict) conflicts.push(fitted.conflict);
    const { extension } = fitted;
    // What it loses against the size it should have, then how much wall is left beside it. The street side is for the door.
    return extension ? [{ extension, cost: (asked.width - extension.width) * 2 + (asked.depth - extension.depth) * 2 + Math.abs(extension.at) * 0.3 - wallLength(host, wall) * 0.05 + (wall === 'front' ? (posts ? -3 : 2) : 0) }] : [];
  })).flat().sort((a, b) => a.cost - b.cost);
  const [best] = options;
  // That a door is on one side says less than what is on the others.
  const conflict = conflicts.find((reason) => side || !reason.startsWith('The door')) ?? conflicts[0] ?? null;
  if (!best) return { edits, id: null, conflict: conflict ?? 'There is no such part.' };
  return { edits: { ...edits, extensions: [...edits.extensions, best.extension] }, id, conflict: side ? conflict : null };
}

/** Moves an extension to the next wall that has room for it, turning round the house. */
export function turnExtension(recipe: HouseRecipe, input: HouseEditsInput, id: string): Tried {
  const edits = normalizeHouseEdits(input);
  const { hosts } = stretched(recipe, edits);
  const extension = edits.extensions.find((entry) => entry.id === id);
  const host = hosts.find((entry) => entry.id === extension?.host);
  if (!extension || !host) return { edits, id: null, conflict: 'There is no such extension.' };
  const others = settled(hosts, edits.extensions).filter((entry) => entry.id !== id);
  const round: readonly HouseSide[] = ['front', 'right', 'back', 'left'];
  let conflict: string | null = null;
  for (let step = 1; step < 4; step += 1) {
    const side = round[(round.indexOf(extension.side) + step) % 4]!;
    if (!host.sides.includes(side)) continue;
    const fitted = fitExtension(host, { ...extension, side, at: 0 }, others);
    if (fitted.extension) return { edits: withExtension(edits, fitted.extension), id, conflict: null };
    conflict ??= fitted.conflict;
  }
  return { edits, id, conflict: conflict ?? 'No other wall has room for it.' };
}

/** One storey more, or one again when it is as tall as the house. */
export function raiseExtension(recipe: HouseRecipe, input: HouseEditsInput, id: string): Tried {
  const edits = normalizeHouseEdits(input);
  const { hosts } = stretched(recipe, edits);
  const extension = edits.extensions.find((entry) => entry.id === id);
  const host = hosts.find((entry) => entry.id === extension?.host);
  if (!extension || !host) return { edits, id: null, conflict: 'There is no such extension.' };
  if (extension.kind !== 'wing') return { edits, id, conflict: 'A lean-to has one storey.' };
  if (host.tops.length < 2) return { edits, id, conflict: 'The house has one storey, and a wing is no taller.' };
  const others = settled(hosts, edits.extensions).filter((entry) => entry.id !== id);
  const { extension: fitted, conflict } = fitExtension(host, { ...extension, storeys: (extension.storeys % host.tops.length) + 1 }, others);
  return fitted ? { edits: withExtension(edits, fitted), id, conflict } : { edits, id, conflict };
}

/** Opens the lowest storey of an extension and stands it on posts, or closes it with walls again. */
export function standOnPosts(recipe: HouseRecipe, input: HouseEditsInput, id: string): Tried {
  const edits = normalizeHouseEdits(input);
  const { hosts } = stretched(recipe, edits);
  const extension = edits.extensions.find((entry) => entry.id === id);
  const host = hosts.find((entry) => entry.id === extension?.host);
  if (!extension || !host) return { edits, id: null, conflict: 'There is no such extension.' };
  const { posts, ...walled } = extension;
  const { wall, open } = RULES.kinds['lean-to'];
  const asked: HouseExtension = { ...walled, ...(posts ? {} : { posts: true as const }), height: extension.kind === 'lean-to' ? (posts ? wall : Math.max(open, extension.height)) : extension.height };
  const { extension: fitted, conflict } = fitExtension(host, asked, settled(hosts, edits.extensions).filter((entry) => entry.id !== id));
  return fitted ? { edits: withExtension(edits, fitted), id, conflict } : { edits, id, conflict };
}

/** Takes an extension away. The wall behind it comes back as it was designed. */
export function removeExtension(input: HouseEditsInput, id: string): HouseEdits {
  const edits = normalizeHouseEdits(input);
  return { ...edits, extensions: edits.extensions.filter((entry) => entry.id !== id) };
}

export const withExtension = (edits: HouseEdits, extension: HouseExtension): HouseEdits => ({ ...edits, extensions: edits.extensions.map((entry) => (entry.id === extension.id ? extension : entry)) });

/** The pull of one part, with values of nothing left out. */
export function withStretch(edits: HouseEdits, id: string, stretch: Readonly<Record<string, number | undefined>>): HouseEdits {
  const { [id]: _old, ...others } = edits.stretches;
  const kept = Object.fromEntries(Object.entries(stretch).filter(([, value]) => value !== undefined && Math.abs(value) > 1e-9));
  return { ...edits, stretches: Object.keys(kept).length > 0 ? { ...others, [id]: kept } : others };
}
