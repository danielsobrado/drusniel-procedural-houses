import { GENERATOR_VERSION as HOUSES, WALL_GENERATOR_VERSION as WALLS } from './generatorVersion.generated';

/** Names the state of the generators. A mesh kept from another version is out of date. Walls have a version of their own. */
export const GENERATOR_VERSION: string = HOUSES;

/** The same for `generateWall`. It leaves out what only houses use, and changes when the way walls are built does. */
export const WALL_GENERATOR_VERSION: string = WALLS;
