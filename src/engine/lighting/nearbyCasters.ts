import type { Visitable } from '../OpenHouses';
import { intoFrame } from '../walkGround';
import { lighting } from './LightingPolicy';
import type { Receiver } from './fireReceivers';

/** Express nearby shells in the receiving house's frame. Repeated designs share their worker copy. */
export function nearbyCasters(target: Visitable, houses: readonly Visitable[]): Receiver[] {
  const copies = new Map<NonNullable<Visitable['shell']>, Receiver['parts']>();
  const result: Receiver[] = [];
  const at = target.shut;
  for (const house of houses) {
    if (house === target || !house.shell) continue;
    const other = house.shut;
    const [x,z] = intoFrame(at, other.x, other.z);
    if (Math.hypot(x,z) > at.reach + other.reach + lighting.casterRangeM) continue;
    let parts = copies.get(house.shell);
    if (!parts) {
      parts = house.shell.parts.filter(p => ['wood','stone','roof','mortar','metal'].includes(p.slot))
        .map(({slot,positions,indices}) => ({slot,positions,indices}));
      copies.set(house.shell,parts);
    }
    result.push({ parts,x,z,y:(other.y ?? 0)-(at.y ?? 0),yaw:other.yaw-at.yaw });
  }
  return result;
}
