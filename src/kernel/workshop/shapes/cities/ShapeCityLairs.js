import { each, fittings } from './ShapeCityFittings.js';
import { RUIN_BLUEPRINTS } from './ShapeCityOutlands.js';

/** Where a dragon sleeps on what it took. */
const treasure = (radius, at = [0, 0]) => [{ is: 'hoard', at, radius }, { is: 'bones', at: [at[0] + radius * 1.1, at[1] + radius], count: 14, radius: 1.6 }];
const moved = (primitives, [x, z]) => primitives.map((p) => ({ ...p, position: [(p.position?.[0] ?? 0) + x, (p.position?.[1] ?? 0) + z] }));

export const LAIR_BLUEPRINTS = {
  'lair-dragon': (st) => [
    fittings('den', 'Den', [{ is: 'den', at: [0, -6], width: 19, depth: 15, height: 8.4, mouth: 10 }, ...treasure(3.1, [0, -5.2]), { is: 'hoard', at: [3.8, -2], radius: 1.1 }, { is: 'clutch', at: [-4.3, -5.6], count: 5, radius: 1.3 }, { is: 'lava', points: [[-4.4, -8.6], [-2.4, -10], [1.4, -10.4], [4.4, -9.6], [6.4, -10.4]], width: 1.2 },
      ...each('shards', [[-10.6, -9, 40], [9.6, -11.4, 200], [11, -3.6, 90], [-9.4, -1, 10]], { height: 6.4 }), ...each('shards', [[-6.4, 2.4, 120], [7.4, 1.6, 300]], { height: 3.4, count: 5 })]),
    fittings('fire', 'Fire', [{ is: 'lava', points: [[10.6, -13], [13.4, -8], [12, -2], [14.6, 4], [12.4, 10], [14, 15]], width: 2 }, { is: 'lava', points: [[-11.6, -13], [-14, -7], [-13, -2.6]], width: 1.3 },
      ...each('scorch', [[-3.6, 5.2], [6, 7.6]], { radius: 2 }), ...each('boulder', [[16, -1], [10.4, 5.4], [-14.6, 1.4], [-9, 4.6], [2.6, 12.6]], { radius: 0.95, moss: 0 }), { is: 'boardwalk', at: [9.8, 7.4], to: [17, 7.8], height: 0.35, arch: 0.5, width: 1.8 }]),
    fittings('dead', 'Those who came before', [{ is: 'skeleton', at: [-10.4, 9], turn: 152, length: 11 }, ...each('bones', [[2, 3.6], [-4, 10.8], [7, 11]], { count: 12 }), ...each('skull-post', [[-3.4, 14.6], [3.4, 14.8], [-4.6, 3], [5, 3.6]], { horns: 1 }), { is: 'stores', at: [5.4, 13], count: 4, radius: 1 }, { is: 'weapon-rack', at: [3.2, 9.6], turn: 30 }, { is: 'shield', at: [1.4, 6.4], y: 0.3, turn: 20 }]),
    ...moved(RUIN_BLUEPRINTS['ruin-tower'](st), [20.5, -3]),
  ],
  'lair-clutch': () => [fittings('nest', 'Nest', [{ is: 'clutch', count: 7, radius: 1.7 }, ...each('shards', [[-3.4, -2, 0], [3.2, -2.6, 130], [0.4, -4, 250]], { height: 3.8 }), { is: 'scorch', at: [3, 2.2], radius: 1.6 }, { is: 'bones', at: [-2.6, 2.4], count: 16 }, { is: 'hoard', at: [-3.6, 0.8], radius: 0.8 }])],
  'lair-bones': () => [fittings('grave', 'Dragon grave', [{ is: 'skeleton', length: 14, ribs: 13 }, ...each('shards', [[-7.6, -3.4, 20], [6.6, -3, 160]], { height: 4.6 }), { is: 'lava', points: [[-9, 3.4], [-3, 4.4], [2, 3.4], [8, 4.8]], width: 1.2 }, { is: 'bones', at: [2, -2.6], count: 14 }, ...each('boulder', [[-4.4, -4], [8.8, 0.6]], { radius: 0.9, moss: 0 })])]
};
