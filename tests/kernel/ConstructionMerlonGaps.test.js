import assert from 'node:assert/strict';
import { test } from 'vitest';
import { constructionPathSegmentIds, normalizeConstructionRecord } from '../../src/kernel/construction/ConstructionSchema.js';
import { createCubicBezierPathFromStroke } from '../../src/kernel/construction/curve/CubicBezierPath.js';
import { planConstruction } from '../../src/kernel/construction/planning/ConstructionPlanner.js';

const LENGTH = 24;
const HEIGHT = 2.2;
const DOOR_WIDTH = 1.4;

function merlonsOver(height = null) {
  const path = createCubicBezierPathFromStroke([[0, 0], [LENGTH / 3, 0], [LENGTH * 2 / 3, 0], [LENGTH, 0]], { simplifyTolerance: 0.01 });
  const [segmentId] = constructionPathSegmentIds(path);
  const record = normalizeConstructionRecord({
    version: 1, id: 'gate', revision: 1, seed: 1, kind: 'wall',
    style: { key: 'ashlar', version: 1 },
    dimensions: { height: HEIGHT, thickness: 0.8 },
    path,
    features: height ? [{ id: 'gap', kind: 'door', segmentId, arcFraction: 0.5, width: DOOR_WIDTH, height, profile: 'flat' }] : [],
    top: { style: 'crenellated', base: HEIGHT, profile: [] },
  });
  const [from, to] = [LENGTH / 2 - DOOR_WIDTH / 2, LENGTH / 2 + DOOR_WIDTH / 2];
  return planConstruction(record).modules.flatMap(({ placements }) => placements ?? [])
    .filter(({ category, support }) => category === 'merlon' && support.span[1] > from && support.span[0] < to).length;
}

test('merlons stand over a door, and not over a gap that reaches the sky', () => {
  assert.ok(merlonsOver() > 0);
  assert.equal(merlonsOver(1.6), merlonsOver());
  assert.equal(merlonsOver(HEIGHT), 0);
});
