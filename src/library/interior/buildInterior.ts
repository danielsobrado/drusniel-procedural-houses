import { createRandom, mixSeed } from '../../kernel/workshop/ProceduralRandom.js';
import type { HouseBounds } from '../HouseMesh';
import type { HouseRecipe } from '../HouseRecipe';
import type { OpenPart } from '../meshPieces';
import { createHouseWalkMap } from '../walkMap';
import { connectRooms } from './connectRooms';
import { drawWays } from './drawWays';
import { furnishRoom } from './furnishRoom';
import type { Furnishing } from './furniture';
import type { HouseInterior, HouseOpening } from './HouseInterior';
import { RoomBuilder } from './RoomBuilder';
import { bakeRoomLight, type LitRoom } from './roomLight';
import { findRooms, type RoomPlan } from './RoomPlan';

const SEED_LANE = 0x1d00;
const HALL_AREA = 48;
const CLOSET_AREA = 7;
const USES: Readonly<Record<string, Furnishing>> = {
  smithy: 'store', bakery: 'store', shop: 'store', warehouse: 'store', barn: 'store',
  tavern: 'hall', 'deck-tavern': 'hall', 'market-hall': 'hall', chapel: 'hall',
  tower: 'guard', 'square-tower': 'guard', gatehouse: 'guard', manor: 'hall'
};

export interface FurnishedHouse {
  /** What was in the house already, with the furnishing after it. */
  readonly parts: readonly OpenPart[];
  /** For each part, two bytes a vertex. Null when the house has no room. */
  readonly light: readonly Uint8Array[] | null;
  readonly interior: HouseInterior;
}

function useOf(recipe: HouseRecipe, room: RoomPlan): Furnishing {
  if (room.area < CLOSET_AREA) return 'store';
  return USES[recipe.variant ?? ''] ?? USES[recipe.archetype] ?? (room.area > HALL_AREA ? 'hall' : 'home');
}

/** Finds the rooms of an open house, furnishes them and bakes their light. */
export function buildInterior(recipe: HouseRecipe, parts: readonly OpenPart[], bounds: HouseBounds, openings: readonly HouseOpening[]): FurnishedHouse {
  const walk = createHouseWalkMap({ parts: parts as never, bounds });
  const random = createRandom(mixSeed(recipe.seed, SEED_LANE)) as () => number;
  const { rooms: plans, ways } = connectRooms(findRooms(parts, bounds, walk, openings), walk, bounds, random);
  if (plans.length === 0) return { parts, light: null, interior: { rooms: [], ways: [], openings } };
  const builder = new RoomBuilder(random);
  const lit: LitRoom[] = [];
  const rooms = plans.map((plan) => {
    const { lights, middle } = furnishRoom(builder, plan, walk, useOf(recipe, plan), random, ways, openings);
    lit.push({ plan, lights });
    return { floor: plan.floor, ceiling: plan.ceiling, area: plan.area, middle, bounds: plan.bounds, openings: plan.openings, fire: lights[0]?.at ?? null };
  });
  drawWays(builder, ways, plans, walk);
  const all = builder.empty ? parts : [...parts, builder.part()];
  const light = bakeRoomLight(all, lit);
  if (!builder.empty) {
    const own = light[light.length - 1] as Uint8Array;
    builder.flames.forEach((flame, vertex) => { if (flame) own[vertex * 2 + 1] = 255; });
  }
  return { parts: all, light, interior: { rooms, ways, openings } };
}
