import { expect, test } from 'vitest';
import { builtOn } from './builtOn';

/** Round, leaning, raised, under an upper floor that juts out, on a terrace and round again. */
test.each([
  ['elenoria-house-round', 'wing', 'back'], ['wyrmreach-house-round', 'wing', undefined], ['grukmar-orc-house-longhouse', 'lean-to', undefined], ['grukmar-goblin-house-cottage', 'wing', 'back'],
  ['jettied-townhouse', 'wing', 'back'], ['lumeshire-house-hillside', 'lean-to', 'back'], ['round-watchtower', 'lean-to', undefined], ['umbrakor-house-courtyard', 'lean-to', undefined]
] as const)('%s takes a %s that is one room with it', (id, kind, side) => {
  const { rooms, before, shut, wet } = builtOn(id, kind, side);
  expect(wet).toEqual([]);
  expect(shut).toBe(0);
  expect(rooms).toBeGreaterThanOrEqual(before);
}, 60_000);
