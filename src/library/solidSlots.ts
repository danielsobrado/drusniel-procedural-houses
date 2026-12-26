import type { HouseSlot } from './HouseMesh';

/** What a body can walk into, and stand on. */
export const SOLID: ReadonlySet<HouseSlot> = new Set(['stone', 'mortar', 'wood', 'roof', 'recess', 'room']);
