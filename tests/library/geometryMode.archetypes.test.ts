import { test } from 'vitest';
import { expectSameGeometry } from './geometryMode';

test.each(['house-cottage', 'house-generated', 'tower', 'wall', 'gatehouse', 'manor'])('%s has the same geometry with and without its materials', expectSameGeometry);
