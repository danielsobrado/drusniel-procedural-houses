import { addExtension, editHouse, generateHouse, NO_EDITS, normalizeHouseRecipe, type ExtensionKind, type HouseRecipe, type HouseSide } from '../../src/library/index';
import { createHouseRecipe } from '../../src/library/presets';
import { rainsIn } from './roofed';
import { roomsReached } from './walkable';

export const designed = (id: string): HouseRecipe => normalizeHouseRecipe(createHouseRecipe(id));

/** Builds on to a design and says how many rooms it had and has, and where it rains in. */
export function builtOn(id: string, kind: ExtensionKind, side: HouseSide | undefined, width?: number): { rooms: number; before: number; shut: number; wet: string[] } {
  const recipe = designed(id);
  const { edits, id: added, conflict } = addExtension(recipe, NO_EDITS, kind, side);
  if (!added) throw new Error(`${id}: ${conflict}`);
  const wanted = width ? { ...edits, extensions: edits.extensions.map((entry) => ({ ...entry, width })) } : edits;
  const mesh = generateHouse(editHouse(recipe, wanted), { interior: true });
  const reached = roomsReached(mesh);
  return { rooms: reached.length, before: generateHouse(recipe, { interior: true }).interior!.rooms.length, shut: reached.filter((open) => !open).length, wet: rainsIn(recipe, wanted, mesh) };
}
