import type { HouseRecipe } from '../HouseRecipe';
import { volumeUse } from './interiorConfig';
import type { RoomPlan } from './RoomPlan';
import { isRoomUse, type RoomUse } from './rooms';

const HALL_AREA = 48;
const CLOSET_AREA = 7;
/** Metres above the lowest floor at which another storey begins. */
const STOREY = 1.5;
/** A room this much smaller than the greatest on its storey is not where the trade is done. */
const SIDE_ROOM = 0.45;
/** For a house of one archetype whose recipe does not say what it is for. */
const ARCHETYPES: Readonly<Record<string, RoomUse>> = {
  smithy: 'smithy', bakery: 'bakery', shop: 'shop', warehouse: 'store', barn: 'stable',
  tavern: 'tavern', 'deck-tavern': 'tavern', 'market-hall': 'hall', chapel: 'nave',
  tower: 'guard', 'square-tower': 'guard', gatehouse: 'guard', manor: 'hall'
};
const UPSTAIRS: Readonly<Partial<Record<RoomUse, RoomUse>>> = { tavern: 'guest', home: 'guest', shop: 'guest', bakery: 'guest', smithy: 'guest', hall: 'study', nave: 'store', stable: 'store' };
const BESIDE: Readonly<Partial<Record<RoomUse, RoomUse>>> = { home: 'guest', study: 'study', guard: 'store', stable: 'stable', workshop: 'store' };

interface Volume {
  readonly kind?: string;
  readonly id?: string;
  readonly position?: readonly [number, number];
  readonly rotation?: number;
  readonly footprint?: { readonly width: number; readonly depth: number };
}

/** The volume of a free-form house that a room lies in. */
function volumeAt(recipe: HouseRecipe, x: number, z: number): string | undefined {
  return (recipe.composition.primitives as readonly Volume[]).find(({ kind, position, footprint, rotation = 0 }) => {
    if (kind !== 'curved-volume' || !position || !footprint) return false;
    const turn = (rotation * Math.PI) / 180;
    const [dx, dz] = [x - position[0], z - position[1]];
    const [lx, lz] = [dx * Math.cos(turn) + dz * Math.sin(turn), dz * Math.cos(turn) - dx * Math.sin(turn)];
    return Math.abs(lx) < footprint.width / 2 && Math.abs(lz) < footprint.depth / 2;
  })?.id;
}

/** What each room of a house is for: its trade in the greatest room below, beds above, stores beside. */
export function usesOf(recipe: HouseRecipe, rooms: readonly RoomPlan[]): readonly RoomUse[] {
  const lowest = Math.min(...rooms.map(({ floor }) => floor));
  const given = recipe.context?.use;
  return rooms.map((room) => {
    const own = volumeUse(volumeAt(recipe, ...room.middle) ?? '');
    if (own) return own;
    if (room.area < CLOSET_AREA) return 'store';
    const use = isRoomUse(given) ? given : ARCHETYPES[recipe.variant ?? ''] ?? ARCHETYPES[recipe.archetype] ?? (room.area > HALL_AREA ? 'hall' : 'home');
    if (room.floor > lowest + STOREY) return UPSTAIRS[use] ?? use;
    const greatest = Math.max(...rooms.filter(({ floor }) => Math.abs(floor - room.floor) < STOREY).map(({ area }) => area));
    return room.area < greatest * SIDE_ROOM ? BESIDE[use] ?? 'store' : use;
  });
}
