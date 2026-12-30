import { Group, Matrix4, type Camera, type WebGPURenderer } from 'three/webgpu';
import { craft } from '../../kernel/craft/settings.generated.js';
import { buildHierarchy, type Entry } from './settlementTree';
import { createHouseCrowd, type HouseCopy, type HouseCrowdOptions } from './houseCrowd';
import type { HouseObject } from './houseObject';
import { detailBounds } from './projectedDetail';
import { settlementShell } from './settlementGeometry';
import { HOUSE_WEATHER, type HouseWeather } from './houseWeather';

const cfg = craft.settlement;

export interface SettlementDesign extends Pick<HouseCrowdOptions, 'contact' | 'windowLevel'> {
  readonly house: HouseObject;
  readonly copies: readonly HouseCopy[];
}

export interface SettlementOptions {
  renderer?: WebGPURenderer;
  weather?: HouseWeather;
  proxies?: boolean;
  /** Prepare one design per animation frame, keeping the original crowds visible throughout. */
  defer?: boolean;
  onReady?: () => void;
  lodScale?: number;
}

/** Static design placements share one spatially ordered index buffer across the settlement. */
export function createSettlement(designs: readonly SettlementDesign[], options: SettlementOptions = {}) {
  const object = new Group();
  const { renderer, lodScale = 1, weather = HOUSE_WEATHER } = options;
  const crowds = designs.map(({house,copies,contact,windowLevel}) =>
    createHouseCrowd(house,copies,{renderer,lodScale,contact,windowLevel}));
  for (const crowd of crowds) object.add(crowd.object);
  const entries: Entry[] = [];
  const enabled = cfg.enabled && options.proxies !== false && designs.reduce((n,d) => n+d.copies.length,0) >= cfg.minimumCopies;
  let remaining = cfg.maxBytes;
  const lookup: Entry[][] = [];
  const hidden = designs.map(({copies}) => new Uint8Array(copies.length));
  let hierarchy: ReturnType<typeof buildHierarchy> | undefined;
  let frame = 0;
  function prepare({house,copies,windowLevel}: SettlementDesign, design: number) {
    if (!copies.length) return [];
    const shell = settlementShell(house);
    if (!shell) return [];
    const bytes = (shell.positions.byteLength + shell.paint.byteLength + shell.indices.byteLength) * copies.length;
    if (bytes > remaining) return [];
    remaining -= bytes;
    const local = detailBounds(house.meshes);
    return copies.map((copy,index) => {
      const placement = new Matrix4().makeRotationY(copy.yaw).setPosition(copy.x,copy.y ?? 0,copy.z);
      const entry: Entry = {
        shell, count: shell.indices.length, error: shell.error, lamps: shell.lamps, copy, vertex: 0, start: 0, hidden: !!hidden[design]![index],
        bounds: local.clone().applyMatrix4(placement),
        windowLevel: windowLevel && (() => windowLevel(index)),
        switchTo: on => crowds[design]!.setProxied(index,on)
      };
      entries.push(entry);
      return entry;
    });
  }
  function finish() {
    hierarchy = buildHierarchy(entries, weather, lodScale);
    object.add(hierarchy.object);
  }
  function advance() {
    frame = 0;
    if (lookup.length === designs.length) {
      finish();
      options.onReady?.();
      return;
    }
    lookup.push(prepare(designs[lookup.length]!, lookup.length));
    frame = requestAnimationFrame(advance);
  }
  if (enabled) {
    if (options.defer && typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(advance);
    else {
      designs.forEach((design,i) => lookup.push(prepare(design,i)));
      finish();
      options.onReady?.();
    }
  }
  return {
    object,
    get proxyStats() {
      return hierarchy?.proxyStats ?? { eligible: 0, selected: 0, bytes: 0, draws: 0, triangles: 0 };
    },
    show(design: number, copy: number, visible: boolean) {
      crowds[design]!.show(copy,visible);
      hidden[design]![copy] = Number(!visible);
      const entry = lookup[design]?.[copy];
      if (entry) { entry.hidden = !visible; hierarchy?.invalidate(); }
    },
    refreshWindows() {
      for (const crowd of crowds) crowd.refreshWindows();
      hierarchy?.refreshWindows();
    },
    update(camera: Camera, height?: number) {
      hierarchy?.update(camera,height);
      for (const crowd of crowds) crowd.update(camera,height);
    },
    dispose() {
      object.removeFromParent();
      for (const crowd of crowds) crowd.dispose();
      if (frame) cancelAnimationFrame(frame);
      hierarchy?.dispose();
    }
  };
}
