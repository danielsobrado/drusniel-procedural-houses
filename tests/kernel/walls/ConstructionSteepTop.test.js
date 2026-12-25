import { describe, expect, it } from 'vitest';
import { drawWall, raiseWall } from '../../../src/library/walls/index';
import { planConstruction } from '../../../src/kernel/construction/planning/ConstructionPlanner.js';

const PEAK = { x: 5, z: 0 };

function stonesOf(top) {
  const wall = drawWall([{ x: 0, z: 0 }, { x: 10, z: 0 }], { id: 'peak', shape: 'line', seed: 1, look: { top, height: 2.2 } });
  const plan = planConstruction(raiseWall(wall, PEAK, 2, { radius: 3 }));
  return plan.modules.flatMap(({ placements }) => placements ?? []);
}

describe('a steep wall top', () => {
  it.each(['irregular', 'flat', 'crenellated'])('climbs in level blocks that all rest on something (%s)', (top) => {
    const stones = stonesOf(top);
    const bodies = stones.filter(({ category }) => category === 'field');
    expect(Math.max(...bodies.map(({ support }) => support.top))).toBeGreaterThan(3.4);
    for (const { support, category } of stones) {
      if (support.bottom < 0.1 || category === 'coping') continue;
      const [from, to] = support.span;
      const held = bodies.some((other) => other.support.span[0] < to && other.support.span[1] > from
        && Math.abs(other.support.top - support.bottom) < 0.2 && other.support.bottom < support.bottom);
      const stacked = category !== 'field' && stones.some((other) => Math.abs(other.support.top - support.bottom) < 0.2);
      expect(held || stacked, `${category} at ${from.toFixed(2)}, ${support.bottom.toFixed(2)}`).toBe(true);
    }
  });
});
