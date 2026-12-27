import { beveledBox } from '../ProceduralWorkshopGeometry.js';
import { boxFacades, facadePoint } from './HouseFacade.js';
import { HouseKit } from './HouseKit.js';
import { storeyHostId } from './HouseStoreys.js';

const PANEL = 0.06;

const plain = ({ width, height, depth, position, rotation }) => beveledBox({ width, height, depth, position, rotation, detail: 1, bevelRatio: 0.01 });

/** A kit for the masses alone. Builders ask it for `sketch` before they start on tiles, stones and trim. */
export class SketchKit extends HouseKit {
  get sketch() {
    return true;
  }

  stone(params) {
    return this.add('stone', plain(params));
  }

  shade(geometry) {
    return geometry;
  }
}

/** A storey as one block, with a panel where each opening will be. */
export function blockStorey(kit, storey, resolved) {
  const { x0, x1, y0, y1, z0, z1 } = storey.box;
  const facades = boxFacades(storey.box);
  kit.add(storey.wall === 'stone' ? 'stone' : 'mortar', plain({
    width: x1 - x0, height: y1 - y0, depth: z1 - z0, position: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  }));
  for (const facade of Object.values(facades)) {
    if ((storey.skip ?? []).includes(facade.side)) continue;
    for (const { centerX, bottom, width, springHeight, radius } of resolved.get(storeyHostId(storey, facade.side)) ?? []) {
      const height = springHeight + radius;
      kit.add('recess', plain({
        width, height, depth: PANEL, position: facadePoint(facade, facade.length / 2 + centerX, y0 + bottom + height / 2, 0), rotation: [0, facade.yaw, 0],
      }));
    }
  }
  return facades;
}
