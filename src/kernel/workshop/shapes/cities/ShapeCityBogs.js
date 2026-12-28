import { door, r2, win } from './ShapeCityParts.js';
import { dwelling, each, fittings } from './ShapeCityFittings.js';

/** Goblins build over the water: mud huts on tall piles, and planks and ropes from each to the next. */
const GREEN = '#7dff5a', BREW = '#7fd23a', AMBER = '#ffb04a';

/**
 * A hut of mud and crooked timber on a deck of its own. Everything of it is in its own frame, its door to the front.
 * `floor` is how high it stands over the water, `ladder` whether one climbs to it by a ladder.
 */
function hut(st, id, { at = [0, 0], turn = 0, w = 4, d = 3.7, h = 2.5, rise = 2.3, floor = 1.6, deck = 1.5, side = 0, rails = 'front left right', gaps = [], cover = 'boards', patches = 'tin', pipe = 0.26, more = [], features = [], doors = true }) {
  const main = dwelling(st, id, 'Mud hut', {
    at, rotation: turn, w, d, h, elevation: floor, surface: 'plaster', facade: 'timber', axis: 'depth',
    roof: { family: 'gable', rise, overhang: 0.55, sweep: 0.3, sag: 0.24, ...(cover === 'boards' ? { cover } : {}), ...(patches ? { patches } : {}) },
    openings: [...(doors ? [door('door', 'front', -0.25, { width: 0.95, height: 1.95 }), win('front', 'front', 0.85, 1, { width: 0.6, height: 0.75 })] : [win('front', 'front', 0, 1, { width: 0.7, height: 0.8 })]),
      win('left', 'left', 0.1, 0.95, { width: 0.65, height: 0.75 }), win('right', 'right', -0.1, 0.95, { width: 0.65, height: 0.75 }), win('loft', 'front', 0, h + rise * 0.28, { width: 0.5, height: 0.5, profile: 'arched' })],
    features
  });
  const items = [
    { is: 'platform', at: [r2(side / 2), r2(deck / 2)], width: r2(w + 0.9 + Math.abs(side)), depth: r2(d + 0.7 + deck), height: floor, sides: rails, gaps },
    { is: 'stovepipe', at: [r2(-w * pipe), r2(-d * 0.18)], y: r2(floor + h + rise * (1 - pipe * 2) - 0.1), height: 2 },
    { is: 'lantern', at: [r2(w * 0.12), r2(d / 2 + 0.28)], y: r2(floor + h * 0.86), reach: 0, color: GREEN },
    { is: 'skull', at: [0, r2(d / 2 + 0.6)], y: r2(floor + h + rise * 0.83), size: 0.7, horns: 0.4 },
    ...more
  ];
  return [main, fittings(`${id}-deck`, 'Deck and stovepipe', items, at, turn)];
}

/** A roof that leans on a hut, in the frame of that hut. */
function leanTo(st, id, { at, turn = 0, x, z = 0, w = 2, d = 2.6, h = 1.7, floor }) {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return dwelling(st, id, 'Lean-to', { at: [r2(at[0] + x * c - z * s), r2(at[1] + x * s + z * c)], rotation: turn, w, d, h, elevation: floor, posts: false, surface: 'planks', shutters: false,
    roof: { family: 'gable', axis: 'depth', rise: 0.8, overhang: 0.3, sweep: 0.1, sag: 0.2, cover: 'boards', patches: 'tin' }, openings: [win('gap', 'front', 0, 0.8, { width: 0.6, height: 0.6 })], interior: 'none' });
}

const barrels = (x, z, count = 3, y = 0) => ({ is: 'stores', at: [x, z], y, count, radius: 0.62, kind: 'barrels', size: 0.86 });
const POOL = [[-7, -5], [0, -6.4], [7, -5], [8.4, 1], [6, 6.4], [-1, 7.4], [-7.6, 5]];

/** Animals of the bog, in two rings of woven rods. */
const pens = (at = [0, 0]) => [
  { is: 'pen', at: [at[0], at[1]], width: 6.4, depth: 4.6, height: 0.8 },
  ...each('pig', [[-1.6, -0.7, 70], [0.2, -1.1, -20], [1.7, 0.3, -80], [-0.2, 1, 110]].map(([x, z, turn]) => [at[0] + x, at[1] + z, turn]))
];
const frogs = (at) => [
  { is: 'pen', at, width: 6, depth: 4.2, height: 0.75 },
  ...each('frog', [[0.5, -0.7, -30], [1.3, 0.5, 60]].map(([x, z, turn]) => [at[0] + x, at[1] + z, turn]), { size: 1.4 }), { is: 'beetle', at: [r2(at[0] - 1.3), r2(at[1] + 0.2)], turn: 75, size: 1.5 }
];

/** What grows round a pool: pads on it, reeds at its edge. */
const growth = (pads, reeds) => [...each('lily-pads', pads, { radius: 1.9, count: 26 }), ...each('reeds', reeds, { count: 24, radius: 0.62 })];

function wheelhouse(st, at, turn = 0) {
  return [
    dwelling(st, 'wheelhouse', 'Wheelhouse', { at, rotation: turn, w: 2.4, d: 2.5, h: 1.9, elevation: 0.9, surface: 'planks', shutters: false, roof: { family: 'gable', axis: 'depth', rise: 1.5, overhang: 0.35, sweep: 0.2, sag: 0.2, cover: 'boards', patches: 'tin' },
      openings: [door('door', 'front', 0, { width: 0.85, height: 1.6 })], interior: 'none' }),
    fittings('wheel', 'Waterwheel', [
      { is: 'waterwheel', at: [-1.95, 0.2], y: -0.25, radius: 1.45, width: 0.75 }, { is: 'platform', at: [0.1, 0.5], width: 3.3, depth: 4, height: 0.9 },
      ...each('boulder', [[-2.7, 1.2], [-2.7, -0.9], [-1.2, 1.7], [-1.3, -1.3]], { radius: 0.42 }), { is: 'skull', at: [0, 1.62], y: 3.8, size: 0.6 }, { is: 'reeds', at: [1.6, -2], count: 24 }], at, turn)
  ];
}

function village(st) {
  const land = fittings('bog', 'Bog', [
    { is: 'water', points: [[-15.5, -7], [-9, -13.5], [2, -15.5], [13, -13], [20, -6], [20.5, 4], [18, 12.5], [9, 15.5], [1.5, 14], [-3, 11.5], [-8, 8], [-13, 5], [-16.5, 0]] },
    ...growth([[-10, -3], [-1.5, 3.5], [3.5, 7.5], [9, 9.5], [-3, -10], [9, -2.2], [16.5, 0], [-7.5, 2], [12, -11], [3.5, -4]], [[-15.6, -4], [-14.6, 3.4], [-8.6, -13], [-1.6, 12.4], [18.6, 10.4], [20, -2.6], [7.8, 15], [13.6, -12.4], [-6.4, 8.8], [2.4, -15], [2.6, 3.2], [-10.8, 6.8]])
  ]);
  const walks = fittings('walks', 'Boardwalks', [
    { is: 'boardwalk', points: [[5.4, 13.6], [1.4, 10.2], [-1.2, 8.6]], height: 0.85, width: 1.8 }, { is: 'boardwalk', at: [1, 10.6], to: [-2.4, 13.6], height: 0.8, rise: -0.72, width: 1.3 },
    { is: 'boardwalk', points: [[-15.6, 5.6], [-12, 4.9], [-8.6, 4]], height: 0.12, rise: 0.5, width: 1.7 },
    { is: 'boardwalk', at: [-9.8, 1.3], to: [-9.4, 4.4], height: 2.1, rise: -1.5, width: 1.4, rail: 'both' },
    { is: 'boardwalk', points: [[-4, -2.2], [-1.4, 0], [1.2, -1.2], [3, -5.4]], height: 0.95, width: 1.9 },
    { is: 'boardwalk', points: [[5.6, -6.2], [8, -4], [10, -0.6]], height: 0.95, width: 1.8 },
    { is: 'boardwalk', points: [[12.6, -0.2], [9.6, 2.4], [8.4, 4.4], [12, 8.6]], height: 0.85, width: 1.9 }, { is: 'boardwalk', at: [9.4, 3.2], to: [6.2, 3.4], height: 0.85, width: 1.4 },
    { is: 'boardwalk', at: [12, 8.6], to: [9.4, 11.6], height: 0.85, width: 1.8 },
    { is: 'platform', at: [0, -0.7], width: 3.2, depth: 2.8, height: 0.97 }, { is: 'cauldron', at: [0.1, -0.7], y: 0.98, radius: 0.55, color: BREW },
    { is: 'rope-bridge', at: [-9.6, -0.8], to: [-6.7, -4.7], height: 4.0, rise: 0.1, sag: 0.55 }, { is: 'rope-bridge', at: [-2.2, -6.8], to: [2, -9.2], height: 4.1, rise: 0.5, sag: 0.7 }, { is: 'rope-bridge', at: [7.2, -9], to: [10.4, -6.8], height: 4.6, rise: -1.5, sag: 0.5 },
    ...each('lantern', [[-1.2, 6.6, 0], [1.8, 1, 180], [-10.4, 5.8, 180], [7.6, -2.2, 0], [4, 12.9, 20]], { height: 3.2, y: 0.1, color: GREEN }), { is: 'lantern', at: [17.8, -3], turn: 180, height: 2.8, color: AMBER },
    { is: 'boat', at: [13.4, 12.6], turn: 55, y: 0.02 }, { is: 'boat', at: [16.6, 11.2], turn: 10, y: 0.02 }, { is: 'boat', at: [-9.2, -7], turn: -30, y: 0.02 }, { is: 'raft', at: [6.6, 11.2], turn: 60 },
    barrels(9.8, 1, 3, 0.86), barrels(13.4, 0.2, 2, 0.95), { is: 'clothesline', at: [-9.6, 1.6], to: [-6.5, -1.8], height: 3.6, rise: 0.2 }, { is: 'skull-post', at: [8.6, 6.4], y: 0.4, height: 2 }
  ]);
  const shore = fittings('shore', 'Shore', [
    ...frogs([-18, 8.4]), ...pens([-10.4, 12.2]),
    ...each('swamp-tree', [[-22, 1, 20], [-15.8, -13.4, 80], [-5.6, -18.4, 160], [6, -19.6, 220], [16.4, -17, 300], [24.6, -8.6, 40], [25, 5.6, 120]], { height: 11 }),
    ...each('swamp-tree', [[-22.6, 13.6, 200], [21.6, 15, 10]], { height: 8, crown: 0.35 }), ...each('swamp-tree', [[-11, -17.6, 60], [22, -13.4, 200]], { height: 9, moss: 1.6 }),
    ...each('log', [[-16, 15.6, 12], [23.4, 0.6, 24], [-19.6, -5.8, -30]], { length: 4.2, radius: 0.36 }), ...each('mushrooms', [[-16.6, 14.6], [-20.4, -2.6], [-13.4, -11.6], [22.4, 1.4], [20.4, 13.4], [15, -14.8], [-21, 11.6]], { count: 7, radius: 0.9 }),
    ...each('skull-post', [[-14, 8.6], [19.8, 7.4]]), { is: 'stores', at: [-14.4, 6.8], count: 2, radius: 0.6, kind: 'barrels' }, { is: 'lantern', at: [-7.4, 9.6], turn: 180, color: AMBER }, { is: 'lantern', at: [20.6, 11.6], turn: 180, height: 2.7, color: GREEN }
  ]);
  const [a, b, c] = [{ at: [-12.4, -0.6], turn: -22, floor: 2.1 }, { at: [-4.9, -6.4], turn: -8, floor: 4.0 }, { at: [4.6, -9.8], turn: 0, floor: 0.95 }];
  return [
    ...hut(st, 'hut-west', { ...a, w: 4.2, h: 2.7, rails: 'front left', more: [barrels(1.6, 2.7, 2, 2.1)] }), leanTo(st, 'hut-west-side', { ...a, x: -2.7, d: 2.8, h: 1.7 }),
    ...hut(st, 'hut-tower', { ...b, w: 3.8, d: 3.4, rails: 'front left right', gaps: [['front', 0.4, 1], ['left', 0.6, 1.2], ['right', 0.2, 1.2]], more: [{ is: 'platform', at: [0, 0.9], width: 5.8, depth: 6.2, height: 0.95, sides: 'left back', gaps: [] }, { is: 'ladder', at: [0.4, 3.3], y: 0.95, height: 3.05 }, { is: 'spiral-stair', at: [3.4, 1.4], y: 0.95, height: 3.05, radius: 1.35, sweep: 280 }, barrels(-1.8, 2.8, 3, 0.95)] }),
    ...hut(st, 'hut-north', { ...c, w: 4.4, d: 3.8, h: 2.4, rise: 1.7, more: [{ is: 'ladder', at: [1.6, 2], y: 0.95, height: 3 }] , pipe: 0.4 }),
    ...hut(st, 'hut-crown', { at: c.at, turn: c.turn, w: 3.5, d: 3.2, h: 2.3, floor: 4.6, deck: 1.1, rails: 'front left right', gaps: [['left', 0.3, 1.2], ['right', 0.3, 1.2]] }),
    leanTo(st, 'hut-north-left', { ...c, x: -3, w: 2.3, d: 3 }), leanTo(st, 'hut-north-right', { ...c, x: 3.1, z: 0.3, w: 2.4, d: 3 }),
    ...hut(st, 'hut-east', { at: [12.6, -4.8], turn: 20, w: 4.2, d: 3.6, floor: 3.1, side: 0.6, gaps: [['front', -0.9, 1], ['left', 0.4, 1.3]], more: [{ is: 'platform', at: [0.2, 1.4], width: 5.6, depth: 6.2, height: 0.95 }, { is: 'ladder', at: [-0.6, 3.45], y: 0.95, height: 2.15 }, barrels(0.9, 0.6, 5, 0.95), barrels(1.9, 3.2, 2, 3.1)] }),
    ...hut(st, 'hut-south', { at: [-4.4, 6.2], turn: -10, w: 4.3, d: 3.8, h: 2.3, floor: 1.2, cover: 'thatch', side: 0.8, gaps: [['front', 1.4, 1.6]], rails: 'front left', more: [{ is: 'cauldron', at: [-1.4, 2.6], y: 1.2, radius: 0.45, fire: 'no', color: BREW }, barrels(2.6, 0.7, 2, 1.2)] }), leanTo(st, 'hut-south-side', { at: [-4.4, 6.2], turn: -10, floor: 1.2, x: -2.8, w: 2, d: 2.8 }),
    ...hut(st, 'hut-quay', { at: [15.2, 6.4], turn: 14, w: 4.4, d: 3.8, h: 2.3, floor: 0.95, cover: 'thatch', side: 1, gaps: [['front', -1.6, 1.8]], rails: 'front right', more: [barrels(-1.8, 2.5, 2, 0.95)] }), leanTo(st, 'hut-quay-side', { at: [15.2, 6.4], turn: 14, floor: 0.95, x: 2.9, w: 2, d: 2.8 }),
    ...wheelhouse(st, [6.2, 1.8], -6), walks, land, shore
  ];
}

export const BOG_BLUEPRINTS = {
  'house-mudhut': (st) => [...hut(st, 'hut', { floor: 1.5, rails: 'front left right', gaps: [['front', 0.6, 1.1]], more: [{ is: 'ladder', at: [0.6, 3.55], height: 1.5, width: 0.7 }, barrels(-1.5, 0.4, 3)] })],
  'house-stilt-tower': (st) => [...hut(st, 'hut', { w: 3.8, d: 3.4, floor: 3.6, gaps: [['front', -0.6, 1], ['right', 0.2, 1.2]], more: [{ is: 'platform', at: [0, 0.9], width: 5.6, depth: 5.8, height: 0.6 }, { is: 'ladder', at: [-0.6, 3.3], y: 0.6, height: 3 }, { is: 'spiral-stair', at: [3.4, 1.2], y: 0.6, height: 3, radius: 1.3, sweep: 280 }, barrels(-1.4, 1.2, 4, 0.6)] })],
  'bog-wheelhouse': (st) => [...wheelhouse(st, [0, 0]), fittings('bog', 'Bog', [{ is: 'water', points: POOL }, ...growth([[4, 3], [-5, 3.4], [3.6, -4]], [[-6.8, 4.4], [6.6, 4.6], [6.8, -3.6]]), { is: 'boardwalk', at: [0.2, 2.2], to: [1.4, 7.8], height: 0.85, rise: -0.5, width: 1.5 }])],
  'bog-pens': () => [fittings('pens', 'Pens', [...pens([-3.6, 0]), ...frogs([3.6, -0.4]), { is: 'stores', at: [0, 2.6], count: 3, kind: 'barrels' }, { is: 'lantern', at: [0.2, -2.6], color: GREEN }, { is: 'mushrooms', at: [6.6, 2.4] }])],
  'bog-quay': () => [fittings('quay', 'Quay', [{ is: 'water', points: POOL }, ...growth([[4.6, 0], [-5, 2.6], [-3.4, -3.6]], [[-7, 4], [7.4, 2.4], [5.6, -4.8]]),
    { is: 'boardwalk', points: [[0, 9], [0.2, 4], [-0.6, -1]], height: 0.3, rise: 0.45, width: 1.9 }, { is: 'boardwalk', at: [-0.3, 0.8], to: [4.2, -1.2], height: 0.72, width: 1.5 }, { is: 'platform', at: [-0.8, -2], width: 3.2, depth: 2.8, height: 0.77 },
    { is: 'cauldron', at: [-0.8, -2], y: 0.78, color: BREW }, { is: 'boat', at: [2.6, 3], turn: 70, y: 0.02 }, { is: 'boat', at: [4.8, -3], turn: -20, y: 0.02 }, { is: 'raft', at: [-2.8, 2.4], turn: 30 }, { is: 'lantern', at: [1.2, 4.4], height: 3, color: GREEN }, { is: 'lantern', at: [-2.7, -0.8], turn: 180, height: 3.1, color: GREEN }, { is: 'skull-post', at: [-1.4, 8.4] }])],
  'bog-village': village
};
