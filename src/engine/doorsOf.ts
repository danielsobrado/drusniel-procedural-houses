import type { DoorPlace } from '../app/pathStroke';
import type { HouseMesh } from '../library/index';

/** Doors that start higher than this are reached from inside or by stairs of their own. */
const FOOT = 1.2;

/** The doors at the foot of a house. Null when only its rooms would tell, and it was built without them. */
export function doorsOf({ components, interior }: HouseMesh): DoorPlace[] | null {
  const named = components.filter(({ kind, pivot }) => kind === 'door' && pivot[1] < FOOT);
  if (named.length > 0) return named.map(({ pivot: [x, , z], yaw }) => ({ x, z, outX: Math.sin(yaw), outZ: Math.cos(yaw) }));
  if (!interior) return null;
  return interior.rooms.flatMap(({ openings }) => openings.filter(({ kind, centre }) => kind !== 'window' && centre[1] < FOOT)
    .map(({ centre: [x, , z], normal: [outX, outZ] }) => ({ x, z, outX, outZ })));
}
