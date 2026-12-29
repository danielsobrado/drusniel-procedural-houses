import { createRandom, mixSeed } from '../../kernel/workshop/ProceduralRandom.js';
import type { HouseBounds } from '../HouseMesh';
import type { HouseRecipe } from '../HouseRecipe';
import type { OpenPart } from '../meshPieces';
import type { Lap } from '../stopwatch';
import { createHouseWalkMap } from '../walkMap';
import { connectRooms } from './connectRooms';
import { ridgeOver } from './ceiling';
import { drawWays } from './drawWays';
import { furnishRoom } from './furnishRoom';
import type { HouseInterior, HouseOpening } from './HouseInterior';
import { roomStyle } from './interiorConfig';
import { RoomBuilder } from './RoomBuilder';
import { transportSamples, type Transport } from './transportSamples';
import { lightIndex } from './lightIndex';
import { bakeRoomLight, type LitRoom } from './roomLight';
import { findRooms } from './RoomPlan';
import { usesOf } from './useOfRoom';

const SEED_LANE = 0x1d00;

export interface FurnishedHouse {
  readonly transport?: Transport;
  /** What was in the house already, with the furnishing after it. */
  readonly parts: readonly OpenPart[];
  /** For each part, two bytes a vertex. Null when the house has no room. */
  readonly light: readonly Uint8Array[] | null;
  readonly interior: HouseInterior;
}

/** What the generator noted while it built the walls. */
export interface NotedOpenings {
  readonly openings: readonly HouseOpening[];
  /** The middles of the chimneys, in plan. */
  /** Its chimneys: where they stand, and how high they reach. */
  readonly flues: readonly (readonly [number, number, number])[];
}

const laneOf = (name: string): number => [...name].reduce((hash, letter) => (Math.imul(hash, 31) + (letter.codePointAt(0) as number)) | 0, 7) >>> 0;

/** Finds the rooms of an open house, furnishes them and bakes their light. */
export function buildInterior(recipe: HouseRecipe, parts: readonly OpenPart[], bounds: HouseBounds, { openings, flues }: NotedOpenings, lap: Lap = () => undefined, bake: import('../houseMessages').Bake = 'legacy'): FurnishedHouse {
  const walk = createHouseWalkMap({ parts: parts as never, bounds });
  const random = createRandom(mixSeed(recipe.seed, SEED_LANE)) as () => number;
  const { rooms: plans, ways, trodden } = connectRooms(findRooms(parts, bounds, walk, openings), walk, bounds, random);
  lap('rooms');
  if (plans.length === 0) return { parts, light: null, interior: { rooms: [], ways: [], openings } };
  const builder = new RoomBuilder(random);
  const style = roomStyle(recipe.context?.region);
  const uses = usesOf(recipe, plans);
  const lowest = Math.min(...plans.map(({ floor }) => floor));
  const lit: LitRoom[] = [];
  const rooms = plans.map((plan, index) => {
    const use = uses[index]!;
    const { lights, middle, pieces } = furnishRoom(builder, plan, {
      walk, use, style, ways, trodden, flues: flues.map(([x, z]) => [x, z] as const), doors: openings, ground: plan.floor < lowest + 1.5,
      chance: (name) => createRandom(mixSeed(recipe.seed, laneOf(`${index} ${name}`))) as () => number
    });
    lit.push({ plan, lights, cover: (x, z) => walk.ceilingOver(x, z, plan.floor + 1.7), top: ridgeOver(plan, walk) });
    return { ...(bake === 'transport' ? { lights } : {}), use, pieces, floor: plan.floor, ceiling: plan.ceiling, area: plan.area, middle, bounds: plan.bounds, openings: plan.openings, fire: lights[0]?.at ?? null };
  });
  builder.random = random;
  drawWays(builder, ways, plans, walk, style);
  const all = builder.empty ? parts : [...parts, builder.part()];
  lap('furnish');
  const { parts: cut, light } = bakeRoomLight(all, lit, builder.flames, bake === 'legacy' ? undefined : lightIndex(all, builder.flames), bake === 'transport');
  lap('light');
  const interior = { rooms, ways, openings };
  if (bake !== 'transport') return { parts: cut, light, interior };
  const { transport, ids } = transportSamples(cut,light,lit);
  lap('transport');
  return { parts: cut.map((p,i) => ({ ...p, samples: ids[i] })), light, interior, transport };
}
