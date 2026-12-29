import { LAB } from '../config/labConfig';
import { HOUSE_STEP } from '../library/collision';
import { floorUnder, keepOut, outOfFrame } from '../engine/walkGround';
import type { OpenHouse } from '../engine/OpenHouses';
import type { Land } from '../app/land';

/** Validate the entire approach before timing it, including frames skipped in a short smoke run. */
export function doorRoute({ source, obstacle }: OpenHouse, land: Land) {
  const doors = source.interior.rooms.flatMap(room =>
    room.openings.filter(o => o.kind !== 'window').map(door => ({ room, door }))
  ).sort((a,b) => a.room.floor - b.room.floor || b.door.width - a.door.width);
  for (const {room,door} of doors) {
    const [nx,nz] = door.normal;
    const route = [];
    let foot = 0;
    for (let t=0;t<600;t++) {
      const distance = t<150 ? 5-t*4/150 : t<240 ? 1-(t-150)*2/90 : t<450 ? -1 : -1+(t-450)*6/150;
      const yaw = Math.atan2(nx,nz)+source.yaw+Math.PI*Math.min(1,Math.max(0,(t-240)/120),Math.max(0,(450-t)/90));
      const u = door.centre[0]+nx*distance, v = door.centre[2]+nz*distance;
      const [x,z] = outOfFrame(obstacle,u,v);
      const ground = land.at(x,z);
      if (!t) foot = ground;
      const [kx,kz] = keepOut([obstacle],x,z,foot,LAB.walk.radius);
      if (Math.hypot(kx-x,kz-z)>0.001) break;
      foot = floorUnder([obstacle],x,z,foot+HOUSE_STEP,ground);
      const [x0,z0,x1,z1] = room.bounds;
      if (distance < -0.9 && (u<x0 || u>x1 || v<z0 || v>z1 || Math.abs(foot-(source.y??0)-room.floor)>HOUSE_STEP)) break;
      route.push({x,z,yaw,foot});
    }
    if (route.length === 600) return route;
  }
  throw Error('No unobstructed straight doorway route reaches a room. Inspect the walk map before scoring.');
}
