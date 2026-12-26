import { bookcase, desk, net, washstand, weapons } from './furniture/callings';
import { anvil, coolingRack, doughTable, firewood, forge, hearth, oven } from './furniture/fires';
import type { Furniture } from './furniture/Furniture';
import { bed, longTable, stool, table } from './furniture/seating';
import { barrels, baskets, casks, chest, counter, crates, manger, pegs, sacks, shelf, toolRack, workbench } from './furniture/storage';

/** What a room gets, dearest first; it takes as much of the list as fits. A nave is laid out along its length instead. */
export const ROOMS = {
  home: [hearth, table, bed, shelf, chest, stool, barrels, pegs, workbench, crates],
  guest: [bed, chest, washstand, bed, stool, pegs, chest],
  tavern: [hearth, counter, longTable, longTable, shelf, pegs, barrels, longTable, firewood, longTable, barrels, stool, longTable],
  hall: [hearth, longTable, longTable, longTable, shelf, longTable, chest, firewood, longTable, barrels, longTable],
  shop: [counter, shelf, crates, shelf, barrels, baskets, sacks, chest, crates],
  bakery: [oven, doughTable, coolingRack, sacks, firewood, coolingRack, shelf, barrels],
  smithy: [forge, anvil, workbench, toolRack, barrels, crates, toolRack, stool],
  workshop: [workbench, toolRack, crates, shelf, stool, barrels, baskets, workbench],
  study: [desk, bookcase, bookcase, chest, bookcase, hearth, table, stool],
  store: [barrels, crates, sacks, shelf, crates, barrels, chest, sacks],
  guard: [table, weapons, chest, bed, barrels, pegs, crates, bed, stool],
  stable: [manger, sacks, barrels, toolRack, manger, crates],
  nave: [chest]
} as const satisfies Readonly<Record<string, readonly Furniture[]>>;

export type RoomUse = keyof typeof ROOMS;

/** Pieces that the style of a region may ask for by name. */
const BY_NAME = new Map<string, Furniture>([net, casks, pegs, firewood, baskets].map((piece) => [piece.id, piece]));

export const isRoomUse = (use: string | undefined): use is RoomUse => use !== undefined && use in ROOMS;

/** Everything a room would like to have: its fire first, then what the region is known for. */
export function wishesOf(use: RoomUse, extras: readonly string[] = []): readonly Furniture[] {
  const list: readonly Furniture[] = ROOMS[use];
  const own = extras.flatMap((name) => BY_NAME.get(name) ?? []);
  const rest = list.filter((piece) => !own.includes(piece));
  // A fire and somewhere to sit come before anything special.
  const seat = rest.findIndex(({ stands }) => stands === 'free');
  const first = rest.filter((_, index) => index === 0 || index === seat);
  return [...first, ...own, ...rest.filter((_, index) => index !== 0 && index !== seat)];
}

/** Trades have a floor that takes water and boots. */
export const FLAGGED: ReadonlySet<RoomUse> = new Set(['tavern', 'hall', 'bakery', 'smithy', 'nave', 'store', 'stable', 'workshop', 'shop', 'guard']);
