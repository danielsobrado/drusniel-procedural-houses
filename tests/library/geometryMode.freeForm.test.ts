import { test } from 'vitest';
import { expectSameGeometry } from './geometryMode';

test.each(['timber-cottage', 'lumeshire-house-cottage'])('%s has the same geometry with and without its materials', expectSameGeometry);
