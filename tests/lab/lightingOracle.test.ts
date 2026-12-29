import { test, expect } from 'vitest';
import { boxAccuracy } from '../../src/dev/lightingOracle';

test('room links agree with ungrouped reference samples on either side of the divider', () => {
  const result = boxAccuracy();
  expect(result.passed, JSON.stringify(result)).toBe(true);
});
